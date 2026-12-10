import { useState } from 'react'
import { Mic, Sparkles, Square } from 'lucide-react'
import Panel from './Panel'
import { addNotes } from '../lib/notes'
import { useNebula } from '../store/nebula'
import { useDictation } from '../lib/dictation'

/** a title from the first few spoken words */
function titleFrom(text: string) {
  const first = text.split(/(?<=[.!?])\s/)[0].replace(/[.!?,;:]+$/, '')
  const words = first.split(/\s+/)
  return words.length > 7 ? words.slice(0, 7).join(' ') + '…' : first
}
const mmss = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`

export default function NewNotePanel() {
  // a suggestion (e.g. from dark matter) arrives as a one-time draft
  const [draft] = useState(() => {
    const d = useNebula.getState().newDraft
    if (d) useNebula.setState({ newDraft: null })
    return d
  })
  const [title, setTitle] = useState(draft?.title ?? '')
  const [body, setBody] = useState(draft?.body ?? '')
  const [busy, setBusy] = useState(false)
  const asrProgress = useNebula((s) => s.asrProgress)
  const dictation = useDictation((text) => {
    setBody((b) => (b.trim() ? `${b.trimEnd()}\n\n${text}` : text))
    setTitle((t) => t || titleFrom(text))
  })

  const save = async () => {
    if (!body.trim() && !title.trim()) return
    setBusy(true)
    const [n] = await addNotes([{ title, body }])
    setBusy(false)
    useNebula.getState().select(n.id)
  }

  return (
    <Panel title={<h2 className="font-display text-2xl font-bold">New note</h2>} onClose={() => useNebula.setState({ panel: null })}>
      <form
        className="flex flex-1 flex-col gap-3 px-6 pb-6"
        onSubmit={(e) => {
          e.preventDefault()
          save()
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) save()
        }}
      >
        <input
          autoFocus
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Title"
          className="rounded-xl bg-white/5 px-3 py-2.5 font-display text-lg font-bold outline-none ring-1 ring-white/10 placeholder:text-muted/60 focus:ring-ion/60"
        />
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="Write anything. Markdown works. Nebula will find where it belongs."
          className="scroll-thin min-h-48 flex-1 resize-none rounded-xl bg-white/5 p-3 text-[15px] leading-relaxed outline-none ring-1 ring-white/10 placeholder:text-muted/60 focus:ring-ion/60"
        />
        {dictation.supported && (
          <div className="flex items-center gap-3">
            {dictation.state === 'recording' ? (
              <button type="button" onClick={dictation.stop} className="flex items-center gap-2 rounded-full bg-rose/20 px-4 py-2 text-sm font-semibold text-rose ring-1 ring-rose/40 transition hover:bg-rose/30">
                <Square size={12} className="fill-current" /> Stop, {mmss(dictation.elapsed)}
              </button>
            ) : (
              <button
                type="button"
                onClick={dictation.start}
                disabled={dictation.state === 'transcribing'}
                className="flex items-center gap-2 rounded-full bg-white/8 px-4 py-2 text-sm font-semibold transition hover:bg-white/15 disabled:opacity-60"
                title="Speak your note. Whisper transcribes it on this device; the audio never leaves the browser."
              >
                <Mic size={14} className="text-rose" />
                {dictation.state === 'transcribing'
                  ? asrProgress !== null && asrProgress < 100
                    ? `Getting the speech model ${Math.round(asrProgress)}%`
                    : 'Transcribing…'
                  : 'Dictate'}
              </button>
            )}
            {dictation.state === 'recording' && (
              <span className="flex h-6 items-end gap-0.5" aria-hidden>
                {[0.5, 0.8, 1, 0.7, 0.45].map((k, i) => (
                  <span key={i} className="w-1 rounded-full bg-rose transition-[height] duration-75" style={{ height: `${20 + Math.min(80, dictation.level * 100 * k)}%` }} />
                ))}
              </span>
            )}
          </div>
        )}
        {dictation.error && <p className="text-xs text-rose">{dictation.error}</p>}
        <div className="flex items-center justify-between">
          <span className="text-xs text-muted">Ctrl + Enter to save</span>
          <button type="submit" disabled={busy || (!body.trim() && !title.trim())} className="flex items-center gap-2 rounded-full bg-starlight px-5 py-2.5 text-sm font-semibold text-night transition hover:bg-ion disabled:opacity-50">
            <Sparkles size={15} /> {busy ? 'Finding its place…' : 'Add to the sky'}
          </button>
        </div>
      </form>
    </Panel>
  )
}
