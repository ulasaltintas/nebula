/// <reference lib="webworker" />
import {
  pipeline,
  AutoTokenizer,
  AutoModelForCausalLM,
  TextStreamer,
  InterruptableStoppingCriteria,
  env,
  type FeatureExtractionPipeline,
} from '@huggingface/transformers'

env.allowLocalModels = false

const EMBED_MODEL = 'Xenova/bge-small-en-v1.5'
// bge retrieves better when queries carry this instruction (documents don't)
const QUERY_PREFIX = 'Represent this sentence for searching relevant passages: '
type LLMCfg = { id: string; dtype: 'q4f16' | 'q4'; device: 'webgpu' | 'wasm' }
const LLMS: Record<string, LLMCfg> = {
  fast: { id: 'onnx-community/Qwen3-0.6B-ONNX', dtype: 'q4f16', device: 'webgpu' },
  smart: { id: 'onnx-community/Qwen3-1.7B-ONNX', dtype: 'q4f16', device: 'webgpu' },
}
const LLM_CPU: LLMCfg = { id: 'onnx-community/Qwen3-0.6B-ONNX', dtype: 'q4', device: 'wasm' }

type Msg = { role: 'system' | 'user' | 'assistant'; content: string }

let embedder: Promise<FeatureExtractionPipeline> | null = null
let llm: Promise<{ tokenizer: any; model: any; label: string }> | null = null
const stopper = new InterruptableStoppingCriteria()
let currentChoice = 'fast'

const post = (m: unknown) => (self as unknown as Worker).postMessage(m)

function getEmbedder() {
  embedder ??= pipeline('feature-extraction', EMBED_MODEL, {
    dtype: 'q8',
    device: 'wasm',
    progress_callback: (p: any) => {
      if (p.status === 'progress_total') post({ type: 'embed-progress', progress: p.progress })
    },
  }) as Promise<FeatureExtractionPipeline>
  return embedder
}

// ── speech to text (voice notes). whisper-base is multilingual, about 80 MB on WebGPU.
const WHISPER = 'onnx-community/whisper-base'
let whisper: Promise<any> | null = null
function getWhisper() {
  whisper ??= (async () => {
    const progress_callback = (p: any) => {
      if (p.status === 'progress_total') post({ type: 'asr-progress', progress: p.progress })
    }
    const opts = (await hasWebGPU())
      ? { device: 'webgpu', dtype: { encoder_model: 'fp32', decoder_model_merged: 'q4' }, progress_callback }
      : { device: 'wasm', dtype: 'q8', progress_callback }
    const asr = await pipeline('automatic-speech-recognition', WHISPER, opts as any)
    post({ type: 'asr-progress', progress: 100 })
    return asr
  })()
  whisper.catch(() => (whisper = null))
  return whisper
}

async function hasWebGPU() {
  try {
    const gpu = (navigator as any).gpu
    if (!gpu) return false
    return !!(await gpu.requestAdapter())
  } catch {
    return false
  }
}

async function loadModel(cfg: LLMCfg) {
    post({ type: 'llm-status', status: 'loading', model: cfg.id, device: cfg.device })
    const progress_callback = (p: any) => {
      if (p.status === 'progress_total') post({ type: 'llm-progress', progress: p.progress, loaded: p.loaded, total: p.total })
    }
    const tokenizer = await AutoTokenizer.from_pretrained(cfg.id, { progress_callback })
    const model = await AutoModelForCausalLM.from_pretrained(cfg.id, {
      dtype: cfg.dtype,
      device: cfg.device,
      progress_callback,
    })
    // warm-up: compiles shaders so the first real answer starts fast
    post({ type: 'llm-status', status: 'warming', model: cfg.id, device: cfg.device })
    const warm = tokenizer('a')
    await model.generate({ ...warm, max_new_tokens: 1 })
    const label = `${cfg.id.split('/')[1].replace('-ONNX', '')} · ${cfg.device === 'webgpu' ? 'WebGPU' : 'CPU'}`
    post({ type: 'llm-status', status: 'ready', model: cfg.id, device: cfg.device, label })
    return { tokenizer, model, label }
}

function getLLM(choice = 'fast') {
  llm ??= (async () => {
    if (!(await hasWebGPU())) return loadModel(LLM_CPU)
    try {
      return await loadModel(LLMS[choice] ?? LLMS.fast)
    } catch (err) {
      if (choice === 'fast') throw err
      // the bigger model can exceed the browser's memory limits: fall back quietly
      post({ type: 'llm-note', note: `${LLMS[choice].id.split('/')[1]} didn't fit in browser memory, so Nebula switched to the fast model.` })
      return loadModel(LLMS.fast)
    }
  })().catch((err) => {
    llm = null
    post({ type: 'llm-status', status: 'error', error: String(err?.message ?? err) })
    throw err
  })
  return llm
}

const stripThink = (s: string) => s.replace(/<think>[\s\S]*?(<\/think>|$)/g, '').replace(/^\s+/, '')

async function generate(id: string, messages: Msg[], maxTokens: number, greedy = false, think = false) {
  const { tokenizer, model } = await getLLM(currentChoice)
  const inputs = tokenizer.apply_chat_template(messages, {
    add_generation_prompt: true,
    return_dict: true,
    enable_thinking: think,
  } as any)
  let raw = ''
  let tokens = 0
  const t0 = performance.now()
  const streamer = new TextStreamer(tokenizer, {
    skip_prompt: true,
    skip_special_tokens: true,
    callback_function: (text: string) => {
      raw += text
      tokens++
      post({ type: 'token', id, text: stripThink(raw), tps: tokens / ((performance.now() - t0) / 1000) })
    },
  })
  stopper.reset()
  await model.generate({
    ...inputs,
    max_new_tokens: maxTokens,
    ...(greedy ? { do_sample: false } : { do_sample: true, temperature: 0.6, top_p: 0.9 }),
    repetition_penalty: 1.1,
    streamer,
    stopping_criteria: stopper,
  })
  post({ type: 'done', id, text: stripThink(raw) })
}

self.onmessage = async (e: MessageEvent) => {
  const m = e.data
  try {
    switch (m.type) {
      case 'embed': {
        const ex = await getEmbedder()
        const texts = m.query ? m.texts.map((t: string) => QUERY_PREFIX + t) : m.texts
        const out = await ex(texts, { pooling: 'cls', normalize: true })
        post({ type: 'embed-result', id: m.id, vectors: out.tolist() })
        break
      }
      case 'llm-load':
        if (m.reset && llm) {
          const old = await llm.catch(() => null)
          await old?.model.dispose?.()
          llm = null
        }
        currentChoice = m.choice ?? currentChoice
        await getLLM(currentChoice)
        break
      case 'generate':
        await generate(m.id, m.messages, m.maxTokens ?? 512, !!m.greedy, !!m.think)
        break
      case 'transcribe': {
        const asr = await getWhisper()
        const out = await asr(m.audio, { chunk_length_s: 30, stride_length_s: 5 })
        const text = (Array.isArray(out) ? out.map((o: any) => o.text).join(' ') : out.text) as string
        post({ type: 'asr-result', id: m.id, text: text.trim() })
        break
      }
      case 'interrupt':
        stopper.interrupt()
        break
    }
  } catch (err: any) {
    post({ type: 'error', id: m.id, error: String(err?.message ?? err) })
  }
}
