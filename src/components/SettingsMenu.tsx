import { useEffect, useRef, useState } from 'react'
import { Download, Eraser, ImageDown, MoreHorizontal, Trash2, Upload } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { db } from '../lib/db'
import { importFiles } from '../lib/notes'
import { switchModel } from '../lib/ai'
import { useNebula } from '../store/nebula'

export default function SettingsMenu() {
  const [open, setOpen] = useState(false)
  const choice = useNebula((s) => s.llmChoice)
  const note = useNebula((s) => s.llmNote)
  const ref = useRef<HTMLDivElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false)
    window.addEventListener('mousedown', close)
    return () => window.removeEventListener('mousedown', close)
  }, [])

  const exportAll = async () => {
    const notes = (await db.notes.toArray()).map(({ vec: _v, ...n }) => n)
    const blob = new Blob([JSON.stringify(notes, null, 2)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `nebula-notes-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(a.href)
  }
  const removeDemo = async () => {
    const ids = await db.notes.filter((n) => n.source === 'demo').primaryKeys()
    await db.notes.bulkDelete(ids)
    useNebula.getState().select(null)
  }
  const clearAll = async () => {
    if (!confirm('Delete every note in Nebula? This cannot be undone.')) return
    await Promise.all([db.notes.clear(), db.reviews.clear()])
    useNebula.getState().select(null)
  }

  const item = 'flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm transition hover:bg-white/8'
  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen(!open)} aria-label="More options" className="glass grid h-10 w-10 place-items-center rounded-full transition hover:text-ion">
        <MoreHorizontal size={18} />
      </button>
      <input
        ref={fileRef}
        type="file"
        multiple
        accept=".md,.markdown,.txt,.pdf"
        className="hidden"
        onChange={async (e) => {
          const added = await importFiles([...(e.target.files ?? [])])
          if (added.length) useNebula.getState().select(added[0].id)
          e.target.value = ''
        }}
      />
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -6, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.97 }}
            transition={{ duration: 0.15 }}
            className="glass absolute right-0 mt-2 w-72 rounded-2xl p-1.5"
          >
            <p className="px-3 pb-1 pt-2 text-xs font-semibold text-muted">Chat model</p>
            {(
              [
                ['fast', 'Fast', 'Qwen3 0.6B, 570 MB'],
                ['smart', 'Smarter', 'Qwen3 1.7B, 1.4 GB, needs more memory'],
                ['claude', 'Big brain', 'Claude Opus 5.5 via your API key. Sends the matching notes to Anthropic'],
              ] as const
            ).map(([k, name, desc]) => (
              <button key={k} className={item} role="menuitemradio" aria-checked={choice === k} onClick={() => (switchModel(k), setOpen(false))}>
                <span className={`grid h-4 w-4 place-items-center rounded-full border ${choice === k ? 'border-ion' : 'border-white/25'}`}>
                  {choice === k && <span className="h-2 w-2 rounded-full bg-ion" />}
                </span>
                <span className="flex-1">
                  {name}
                  <span className="block text-[11px] text-muted">{desc}</span>
                </span>
              </button>
            ))}
            {note && <p className="px-3 pb-1 text-[11px] leading-snug text-rose">{note}</p>}
            <div className="my-1 h-px bg-white/8" />
            <button className={item} onClick={() => (fileRef.current?.click(), setOpen(false))}>
              <Upload size={15} className="text-ion" /> Import notes or PDFs
            </button>
            <button
              className={item}
              onClick={async () => {
                setOpen(false)
                useNebula.setState({ importStatus: 'Rendering a 4K poster of this view…' })
                try {
                  const { savePoster } = await import('../lib/poster')
                  const r = await savePoster()
                  useNebula.setState({ importStatus: `Saved a ${r.width} × ${r.height} poster to your downloads` })
                } catch (e: any) {
                  useNebula.setState({ importStatus: `Could not save the poster: ${e?.message ?? e}` })
                }
                setTimeout(() => useNebula.setState({ importStatus: null }), 4000)
              }}
            >
              <ImageDown size={15} className="text-ion" /> Save this view as a poster
            </button>
            <button className={item} onClick={() => (exportAll(), setOpen(false))}>
              <Download size={15} className="text-ion" /> Export notes as JSON
            </button>
            <button className={item} onClick={() => (removeDemo(), setOpen(false))}>
              <Eraser size={15} className="text-muted" /> Remove demo notes
            </button>
            <button className={`${item} text-rose`} onClick={() => (clearAll(), setOpen(false))}>
              <Trash2 size={15} /> Delete all notes
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
