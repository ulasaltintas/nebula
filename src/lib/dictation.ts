import { useEffect, useRef, useState } from 'react'
import { transcribe } from './ai'

export type DictationState = 'idle' | 'recording' | 'transcribing'
const MAX_MS = 3 * 60_000

/** decode any recorded blob to the mono 16 kHz samples Whisper expects */
async function toSamples(blob: Blob) {
  const ctx = new AudioContext({ sampleRate: 16_000 })
  try {
    const audio = await ctx.decodeAudioData(await blob.arrayBuffer())
    if (audio.numberOfChannels === 1) return audio.getChannelData(0).slice()
    const a = audio.getChannelData(0)
    const b = audio.getChannelData(1)
    return a.map((v, i) => (v + b[i]) / 2)
  } finally {
    ctx.close()
  }
}

/** Record from the microphone, then transcribe on-device with Whisper. */
export function useDictation(onText: (text: string) => void) {
  const [state, setState] = useState<DictationState>('idle')
  const [error, setError] = useState<string | null>(null)
  const [elapsed, setElapsed] = useState(0)
  const [level, setLevel] = useState(0)
  const rec = useRef<{ mr: MediaRecorder; stream: MediaStream; ctx: AudioContext; raf: number; timer: number; stopAt: number } | null>(null)
  const onTextRef = useRef(onText)
  onTextRef.current = onText

  const cleanup = () => {
    const r = rec.current
    if (!r) return
    cancelAnimationFrame(r.raf)
    clearInterval(r.timer)
    clearTimeout(r.stopAt)
    r.stream.getTracks().forEach((t) => t.stop())
    r.ctx.close()
    rec.current = null
    setLevel(0)
  }
  useEffect(() => cleanup, [])

  const start = async () => {
    setError(null)
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
    } catch (e: any) {
      setError(e?.name === 'NotAllowedError' ? 'Microphone access was blocked. Allow it in the browser’s site settings to dictate.' : 'No microphone found.')
      return
    }
    const chunks: Blob[] = []
    const mr = new MediaRecorder(stream)
    mr.ondataavailable = (e) => e.data.size && chunks.push(e.data)
    mr.onstop = async () => {
      cleanup()
      setState('transcribing')
      try {
        const text = await transcribe(await toSamples(new Blob(chunks, { type: mr.mimeType })))
        if (text) onTextRef.current(text)
        else setError('No speech was detected. Try again a little closer to the mic.')
      } catch (e: any) {
        setError(`Transcription failed: ${e?.message ?? e}`)
      } finally {
        setState('idle')
      }
    }
    // live input level for the meter
    const ctx = new AudioContext()
    const analyser = ctx.createAnalyser()
    analyser.fftSize = 512
    ctx.createMediaStreamSource(stream).connect(analyser)
    const buf = new Uint8Array(analyser.fftSize)
    const tick = () => {
      analyser.getByteTimeDomainData(buf)
      let peak = 0
      for (const v of buf) peak = Math.max(peak, Math.abs(v - 128))
      setLevel(Math.min(1, peak / 64))
      if (rec.current) rec.current.raf = requestAnimationFrame(tick)
    }
    const t0 = Date.now()
    setElapsed(0)
    rec.current = {
      mr,
      stream,
      ctx,
      raf: requestAnimationFrame(tick),
      timer: window.setInterval(() => setElapsed(Date.now() - t0), 250),
      stopAt: window.setTimeout(() => mr.state === 'recording' && mr.stop(), MAX_MS),
    }
    mr.start()
    setState('recording')
  }

  const stop = () => {
    if (rec.current?.mr.state === 'recording') rec.current.mr.stop()
  }

  return { state, error, elapsed, level, start, stop, supported: typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices }
}
