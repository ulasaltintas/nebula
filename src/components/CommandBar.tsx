import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Search, MessageCircle } from 'lucide-react'
import type { Note } from '../lib/db'
import { search, type Hit } from '../lib/notes'
import { useNebula } from '../store/nebula'

export default function CommandBar({ notes }: { notes: Note[] }) {
  const [q, setQ] = useState('')
  const [hits, setHits] = useState<Hit[]>([])
  const [active, setActive] = useState(0)
  const [focused, setFocused] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const reqId = useRef(0)

  // Ctrl/Cmd+K anywhere focuses the bar
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        input.current?.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // live semantic search, debounced
  useEffect(() => {
    const id = ++reqId.current
    if (!q.trim()) {
      setHits([])
      if (useNebula.getState().panel !== 'chat') useNebula.setState({ highlights: {} })
      return
    }
    const t = setTimeout(async () => {
      const r = (await search(q, notes, 6)).filter((h) => h.score > 0.12)
      if (id !== reqId.current) return
      setHits(r)
      setActive(0)
      const top = r[0]?.score ?? 1
      useNebula.setState({ highlights: Object.fromEntries(r.map((h) => [h.note.id, h.score / top])), activeCluster: null })
    }, 220)
    return () => clearTimeout(t)
  }, [q, notes])

  const open = (h: Hit) => {
    useNebula.getState().select(h.note.id)
    input.current?.blur()
  }
  const askIt = () => {
    if (!q.trim()) return
    useNebula.setState({ panel: 'chat', chatDraft: q, selectedId: null })
    setQ('')
    input.current?.blur()
  }

  const showList = focused && hits.length > 0
  return (
    <div className="absolute bottom-5 left-1/2 z-30 w-[min(640px,calc(100vw-2rem))] -translate-x-1/2">
      <AnimatePresence>
        {showList && (
          <motion.ul
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            transition={{ duration: 0.15 }}
            className="glass mb-2 overflow-hidden rounded-2xl p-1.5"
            role="listbox"
          >
            {hits.map((h, i) => (
              <li key={h.note.id} role="option" aria-selected={i === active}>
                <button
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => open(h)}
                  onMouseEnter={() => (setActive(i), useNebula.setState({ hoverId: h.note.id }))}
                  onMouseLeave={() => useNebula.setState({ hoverId: null })}
                  className={`flex w-full items-baseline gap-3 rounded-xl px-3 py-2 text-left transition ${i === active ? 'bg-white/10' : ''}`}
                >
                  <span className="shrink-0 text-sm font-semibold">{h.note.title}</span>
                  <span className="min-w-0 flex-1 truncate text-xs text-muted">{h.note.body}</span>
                  <span className="shrink-0 text-[11px] tabular-nums text-ion/80">{Math.round(h.score * 100)}%</span>
                </button>
              </li>
            ))}
          </motion.ul>
        )}
      </AnimatePresence>

      <div className="glass flex items-center gap-2 rounded-2xl p-2 pl-4">
        <Search size={18} className="shrink-0 text-muted" />
        <input
          ref={input}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') (e.preventDefault(), setActive((a) => Math.min(hits.length - 1, a + 1)))
            else if (e.key === 'ArrowUp') (e.preventDefault(), setActive((a) => Math.max(0, a - 1)))
            else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey || e.shiftKey)) askIt()
            else if (e.key === 'Enter' && hits[active]) open(hits[active])
            else if (e.key === 'Escape') (setQ(''), input.current?.blur())
          }}
          placeholder="Search by meaning, not keywords"
          className="min-w-0 flex-1 bg-transparent py-1.5 text-[15px] outline-none placeholder:text-muted/70"
          aria-label="Search notes"
        />
        <kbd className="hidden shrink-0 rounded-md border border-white/10 px-1.5 py-0.5 text-[11px] text-muted sm:block">Ctrl K</kbd>
        <button
          onClick={askIt}
          disabled={!q.trim()}
          className="flex shrink-0 items-center gap-1.5 rounded-xl bg-white/8 px-3 py-2 text-sm font-semibold transition hover:bg-ion hover:text-night disabled:opacity-40 disabled:hover:bg-white/8 disabled:hover:text-starlight"
          title="Ask the local model (Shift + Enter)"
        >
          <MessageCircle size={15} /> Ask
        </button>
      </div>
    </div>
  )
}
