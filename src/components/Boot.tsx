import { motion } from 'motion/react'
import { useNebula } from '../store/nebula'

export default function Boot({ error, empty }: { error: string | null; empty: boolean }) {
  const progress = useNebula((s) => s.embedProgress)
  const setPanel = useNebula((s) => s.setPanel)
  return (
    <motion.div
      initial={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 1.2 } }}
      className="absolute inset-0 z-20 grid place-items-center bg-night"
    >
      <div className="relative flex flex-col items-center gap-6 px-6 text-center">
        <motion.div
          className="h-28 w-28 rounded-full"
          style={{ background: 'radial-gradient(circle, #fff 0%, #7FE3F0 18%, #6B5BD6 45%, transparent 70%)' }}
          animate={{ scale: [1, 1.12, 1], opacity: [0.85, 1, 0.85] }}
          transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
        />
        {error ? (
          <>
            <h1 className="font-display text-3xl font-bold">The embedding model didn't load</h1>
            <p className="max-w-md text-muted">{error}</p>
            <p className="max-w-md text-sm text-muted">Check your connection (the model downloads once, ~34 MB) and reload the page.</p>
          </>
        ) : empty ? (
          <>
            <h1 className="font-display text-4xl font-bold">An empty sky</h1>
            <p className="max-w-sm text-muted">Every note becomes a star. Similar ideas drift together into constellations.</p>
            <button onClick={() => setPanel('new')} className="rounded-full bg-starlight px-6 py-2.5 font-semibold text-night transition hover:bg-ion">
              Write your first note
            </button>
            <p className="text-sm text-muted">or drop .md / .txt files anywhere</p>
          </>
        ) : (
          <>
            <h1 className="font-display text-4xl font-bold tracking-tight">Nebula</h1>
            <p className="text-muted">Placing your notes in the sky…</p>
            <div className="h-1 w-56 overflow-hidden rounded-full bg-white/10">
              <motion.div className="h-full bg-gradient-to-r from-ion via-haze to-rose" animate={{ width: `${Math.max(6, progress)}%` }} />
            </div>
            <p className="text-xs text-muted/80">First visit downloads a 34 MB embedding model. It runs on your device.</p>
          </>
        )}
      </div>
    </motion.div>
  )
}
