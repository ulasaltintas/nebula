import { useNebula, type ModelChoice } from '../store/nebula'

export type ChatMsg = { role: 'system' | 'user' | 'assistant'; content: string }

const worker = new Worker(new URL('../workers/ai.worker.ts', import.meta.url), { type: 'module' })

type Pending = {
  resolve: (v: any) => void
  reject: (e: Error) => void
  onToken?: (text: string, tps: number) => void
}
const pending = new Map<string, Pending>()
const usingClaude = () => useNebula.getState().llmChoice === 'claude'
/** whether the worker has a local model in memory (so switching back reloads it) */
let localLoaded = false
let seq = 0
const nextId = () => `r${++seq}`

worker.onmessage = (e: MessageEvent) => {
  const m = e.data
  const set = useNebula.setState
  switch (m.type) {
    case 'embed-progress':
      set({ embedProgress: m.progress })
      break
    case 'llm-progress':
      if (!usingClaude()) set({ llmProgress: m.progress })
      break
    case 'llm-status':
      if (m.status === 'ready') localLoaded = true
      if (usingClaude()) break
      set({
        llmStatus: m.status,
        llmLabel: m.label ?? useNebula.getState().llmLabel,
        llmDevice: m.device ?? useNebula.getState().llmDevice,
        llmError: m.error ?? null,
      })
      break
    case 'llm-note':
      set({ llmNote: m.note, llmChoice: 'fast' })
      localStorage.setItem('nebula.model', 'fast')
      break
    case 'asr-progress':
      set({ asrProgress: m.progress })
      break
    case 'asr-result':
      pending.get(m.id)?.resolve(m.text)
      pending.delete(m.id)
      break
    case 'embed-result':
      pending.get(m.id)?.resolve(m.vectors)
      pending.delete(m.id)
      break
    case 'token':
      pending.get(m.id)?.onToken?.(m.text, m.tps)
      break
    case 'done':
      pending.get(m.id)?.resolve(m.text)
      pending.delete(m.id)
      break
    case 'error': {
      const p = m.id && pending.get(m.id)
      if (p) {
        p.reject(new Error(m.error))
        pending.delete(m.id)
      } else console.error('[nebula worker]', m.error)
      break
    }
  }
}

// Embeddings are batched in small chunks so the progress feels alive and the worker stays responsive.
export async function embed(texts: string[], opts: { query?: boolean } = {}): Promise<number[][]> {
  const out: number[][] = []
  for (let i = 0; i < texts.length; i += 16) {
    const id = nextId()
    const chunk = texts.slice(i, i + 16)
    const vecs = await new Promise<number[][]>((resolve, reject) => {
      pending.set(id, { resolve, reject })
      worker.postMessage({ type: 'embed', id, texts: chunk, query: opts.query })
    })
    out.push(...vecs)
  }
  useNebula.setState({ embedReady: true })
  return out
}

export function loadLLM() {
  const { llmStatus, llmChoice } = useNebula.getState()
  if (llmChoice === 'claude') return void checkClaude()
  if (llmStatus === 'idle' || llmStatus === 'error') {
    useNebula.setState({ llmStatus: 'loading', llmProgress: 0, llmNote: null })
    worker.postMessage({ type: 'llm-load', choice: llmChoice })
  }
}

export function switchModel(choice: ModelChoice) {
  localStorage.setItem('nebula.model', choice)
  useNebula.setState({ llmChoice: choice, llmNote: null })
  if (choice === 'claude') return void checkClaude()
  if (localLoaded) {
    useNebula.setState({ llmStatus: 'loading', llmProgress: 0, llmDevice: '' })
    worker.postMessage({ type: 'llm-load', choice, reset: true })
  } else useNebula.setState({ llmStatus: 'idle', llmDevice: '', llmLabel: '' })
}

// ── Claude "big brain" mode: requests go to the local proxy (server/claude-proxy.ts), which holds the key.

const CLAUDE_NAMES: Record<string, string> = {
  'claude-opus-5-5': 'Claude Opus 5.5',
  'claude-sonnet-5-5': 'Claude Sonnet 5.5',
  'claude-haiku-5-5': 'Claude Haiku 5.5',
  'claude-fable-5-2': 'Claude Fable 5.2',
}
const NO_KEY = 'Claude needs an API key: add ANTHROPIC_API_KEY=… to the .env file in the project folder, then restart npm run dev.'

export async function checkClaude() {
  useNebula.setState({ llmStatus: 'warming', llmDevice: 'cloud', llmLabel: 'Claude', llmError: null })
  try {
    const r = await fetch('/api/claude/status')
    if (!r.ok) throw new Error('The Claude proxy is not running. Start the app with npm run dev or npm run preview.')
    const { configured, model } = (await r.json()) as { configured: boolean; model: string }
    if (!usingClaude()) return
    const label = CLAUDE_NAMES[model] ?? model
    if (!configured) useNebula.setState({ llmStatus: 'error', llmLabel: label, llmError: NO_KEY, llmNote: NO_KEY })
    else useNebula.setState({ llmStatus: 'ready', llmLabel: label, llmError: null, llmNote: null })
  } catch (e: any) {
    if (usingClaude()) useNebula.setState({ llmStatus: 'error', llmError: e.message, llmNote: e.message })
  }
}
if (usingClaude()) checkClaude()

let claudeAbort: AbortController | null = null

async function generateClaude(messages: ChatMsg[], onToken: (text: string, tps: number) => void, greedy: boolean) {
  const system = messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n')
  // the API rejects empty turns (e.g. an answer the user stopped before any text)
  const convo = messages.filter((m) => m.role !== 'system' && m.content.trim())
  const ctrl = new AbortController()
  claudeAbort = ctrl
  const t0 = performance.now()
  let text = ''
  try {
    const res = await fetch('/api/claude/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      // short, deterministic jobs (naming) run at low effort; chat gets more room to think
      body: JSON.stringify({ system, messages: convo, maxTokens: greedy ? 1500 : 4000, effort: greedy ? 'low' : 'medium' }),
      signal: ctrl.signal,
    })
    if (!res.ok || !res.body) {
      const j = await res.json().catch(() => ({}))
      throw new Error(j.error ?? `Claude proxy returned ${res.status}`)
    }
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader()
    let buf = ''
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      buf += value
      let nl: number
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl).trim()
        buf = buf.slice(nl + 1)
        if (!line) continue
        const m = JSON.parse(line)
        if (m.error) throw new Error(m.error)
        if (m.t) {
          text += m.t
          onToken(text, text.length / 4 / ((performance.now() - t0) / 1000))
        }
        if (m.done && m.usage) onToken(text, m.usage.out / ((performance.now() - t0) / 1000))
      }
    }
    return text
  } catch (e: any) {
    if (e?.name === 'AbortError') return text
    throw e
  } finally {
    if (claudeAbort === ctrl) claudeAbort = null
  }
}

export function generate(
  messages: ChatMsg[],
  onToken: (text: string, tps: number) => void,
  maxTokens = 512,
  greedy = false,
  think = false,
): Promise<string> {
  if (usingClaude()) return generateClaude(messages, onToken, greedy)
  loadLLM()
  const id = nextId()
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject, onToken })
    worker.postMessage({ type: 'generate', id, messages, maxTokens, greedy, think })
  })
}

/** Whisper, in the worker. Audio must be mono 16 kHz samples. */
export function transcribe(audio: Float32Array): Promise<string> {
  const id = nextId()
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject })
    worker.postMessage({ type: 'transcribe', id, audio }, [audio.buffer])
  })
}

export function interrupt() {
  claudeAbort?.abort()
  worker.postMessage({ type: 'interrupt' })
}

export function cosine(a: number[], b: number[]) {
  let s = 0
  for (let i = 0; i < a.length; i++) s += a[i] * b[i]
  return s // vectors are normalized
}
