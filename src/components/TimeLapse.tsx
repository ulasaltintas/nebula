import { useEffect, useMemo } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Square } from 'lucide-react'
import type { Note } from '../lib/db'
import type { Galaxy } from '../lib/layout'
import { useNebula } from '../store/nebula'

export function startTimeLapse() {
  useNebula.setState({ reveal: 0, panel: null, selectedId: null, highlights: {}, activeCluster: null, wormhole: null })
}
const stop = () => useNebula.setState({ reveal: null })

/** Replays the galaxy forming: one star per note, in the order they were written. */
export default function TimeLapse({ notes, galaxy }: { notes: Note[]; galaxy: Galaxy }) {
  const reveal = useNebula((s) => s.reveal)
  const order = useMemo(() => [...notes].sort((a, b) => a.createdAt - b.createdAt), [notes])
  const playing = reveal !== null

  useEffect(() => {
    if (!playing) return
    // about 10 seconds in total, but never so fast a star can't be read
    const ms = Math.min(450, Math.max(160, 10_000 / order.length))
    const t = setInterval(() => {
      const r = useNebula.getState().reveal
      if (r === null) return clearInterval(t)
      if (r >= order.length) {
        clearInterval(t)
        // hold the finished sky for a beat, then hand the galaxy back
        setTimeout(stop, 1600)
        return
      }
      useNebula.setState({ reveal: r + 1 })
    }, ms)
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && stop()
    window.addEventListener('keydown', esc)
    return () => {
      clearInterval(t)
      window.removeEventListener('keydown', esc)
    }
  }, [playing, order.length])

  const newest = reveal ? order[Math.min(reveal, order.length) - 1] : null
  const color = newest && galaxy.clusters.find((c) => c.index === galaxy.byId.get(newest.id)?.cluster)?.color
  const date = newest && new Date(newest.createdAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })

  return (
    <AnimatePresence>
      {playing && (
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 12 }}
          className="glass absolute bottom-24 left-1/2 z-30 w-[min(460px,calc(100vw-2rem))] -translate-x-1/2 rounded-2xl px-4 py-3"
          role="status"
          aria-live="polite"
        >
          <div className="flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-[11px] text-muted">
                {reveal! >= order.length ? `All ${order.length} stars` : `Star ${Math.max(1, reveal!)} of ${order.length}`}
                {date ? `, written ${date}` : ''}
              </p>
              <p className="truncate font-display text-[15px] font-bold" style={{ color: color ?? undefined }}>
                {newest?.title ?? 'In the beginning, an empty sky'}
              </p>
            </div>
            <button onClick={stop} aria-label="Stop the time-lapse" className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-white/8 transition hover:bg-rose/25">
              <Square size={12} />
            </button>
          </div>
          <div className="mt-2 h-0.5 overflow-hidden rounded-full bg-white/10">
            <div className="h-full bg-gradient-to-r from-ion to-rose transition-[width] duration-300" style={{ width: `${(Math.min(reveal!, order.length) / order.length) * 100}%` }} />
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
