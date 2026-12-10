import { useState } from 'react'
import { GraduationCap, History, Telescope, Wand2 } from 'lucide-react'
import { useLiveQuery } from 'dexie-react-hooks'
import { startTimeLapse } from './TimeLapse'
import type { Galaxy } from '../lib/layout'
import { clusterSignature } from '../lib/layout'
import type { Note } from '../lib/db'
import { db } from '../lib/db'
import { generate, embed, cosine } from '../lib/ai'
import { useNebula } from '../store/nebula'

/** small models ramble: keep only something that looks like a short name, else keep the keyword label */
function cleanName(raw: string) {
  const line = (raw.split('\n').map((l) => l.trim()).find(Boolean) ?? '').split(/[,;/(]/)[0]
  const words = line.replace(/^(title|name|topic)\s*:\s*/i, '').replace(/["*_.:#]/g, ' ').split(/\s+/).filter(Boolean)
  if (!words.length || words.length > 4) return null
  const small = new Set(['and', 'in', 'of', 'the', 'for', 'on', 'with', 'to'])
  const title = words
    .map((w, i) => (w === w.toUpperCase() && w.length <= 5 ? w : i > 0 && small.has(w.toLowerCase()) ? w.toLowerCase() : w[0].toUpperCase() + w.slice(1).toLowerCase()))
    .join(' ')
  return title.length <= 28 ? title : null
}

/** The local LLM picks (or improves on) the best name from the zero-shot topic shortlist. */
async function nameConstellations(galaxy: Galaxy, notes: Note[], onStep: (i: number) => void) {
  const byId = new Map(notes.map((n) => [n.id, n]))
  // start fresh so a re-run can fix earlier names
  const names: Record<string, string> = {}
  for (const [i, c] of galaxy.clusters.entries()) {
    onStep(i)
    const titles = c.ids.map((id) => `- ${byId.get(id)?.title}`).join('\n')
    const options = c.candidates.slice(0, 5).join(', ')
    const raw = await generate(
      [
        {
          role: 'user',
          content: `Notes in one group:\n${titles}\n\nPossible names: ${options}\n\nReply with the single best name for this group. You may pick one from the list or write a better 2-3 word name. Reply with the name only.`,
        },
      ],
      () => {},
      12,
      true,
    )
    let name = cleanName(raw)
    // the embedding model fact-checks the LLM: keep its name only if it fits the
    // cluster at least about as well as the best zero-shot topic does
    if (name && c.candidates[0] && name !== c.candidates[0]) {
      const vecs = c.ids.map((id) => byId.get(id)!.vec)
      const centroid = vecs[0].map((_, j) => vecs.reduce((s, v) => s + v[j], 0))
      const norm = Math.hypot(...centroid) || 1
      const [nv, cv] = await embed([name, c.candidates[0]], { query: true })
      const fit = (v: number[]) => cosine(v, centroid) / norm
      if (fit(nv) < fit(cv) * 0.97) name = c.candidates[0]
    }
    if (import.meta.env.DEV) console.debug('[nebula] cluster name', { raw, name, candidates: c.candidates })
    const taken = new Set(galaxy.clusters.filter((o) => o.index !== c.index).map((o) => names[clusterSignature(o.ids)]))
    if (name && !taken.has(name)) names[clusterSignature(c.ids)] = name
    await db.meta.put({ key: 'clusterNames', value: names })
  }
}

export default function Legend({ galaxy, notes }: { galaxy: Galaxy; notes: Note[] }) {
  const activeCluster = useNebula((s) => s.activeCluster)
  const llmChoice = useNebula((s) => s.llmChoice)
  const due = useLiveQuery(() => db.reviews.where('due').belowOrEqual(Date.now()).count(), []) ?? 0
  const [naming, setNaming] = useState<number | null>(null)

  const run = async () => {
    setNaming(0)
    try {
      await nameConstellations(galaxy, notes, setNaming)
    } finally {
      setNaming(null)
    }
  }

  return (
    <nav aria-label="Constellations" className="glass absolute bottom-24 left-4 z-20 hidden w-64 rounded-3xl p-3 sm:left-5 md:block">
      <div className="flex items-center justify-between px-2 pb-1 pt-1">
        <h2 className="font-display text-sm font-bold text-muted">Constellations</h2>
        <button
          onClick={run}
          disabled={naming !== null}
          className="flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-1 text-xs font-semibold text-rose transition hover:bg-rose/10 disabled:opacity-70"
          title={llmChoice === 'claude' ? 'Let Claude name each group' : 'Let the local model name each group'}
        >
          <Wand2 size={13} className={naming !== null ? 'animate-pulse' : ''} />
          {naming !== null ? `Naming ${naming + 1}/${galaxy.clusters.length}` : 'Name with AI'}
        </button>
      </div>
      <ul className="scroll-thin max-h-[40vh] overflow-y-auto">
        {galaxy.clusters.map((c) => {
          const on = activeCluster === c.index
          return (
            <li key={c.index}>
              <button
                onClick={() => useNebula.setState({ activeCluster: on ? null : c.index, highlights: {} })}
                aria-pressed={on}
                className={`flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left transition hover:bg-white/6 ${on ? 'bg-white/8' : ''}`}
              >
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: c.color, boxShadow: `0 0 12px ${c.color}` }} />
                <span className="min-w-0 flex-1 truncate text-sm font-medium" style={on ? { color: c.color } : undefined}>
                  {c.label}
                </span>
                <span className="text-xs tabular-nums text-muted">{c.ids.length}</span>
              </button>
            </li>
          )
        })}
      </ul>
      <button
        onClick={startTimeLapse}
        title="Replay the galaxy forming, one note at a time, in the order you wrote them"
        className="mt-1 flex w-full items-center gap-2 rounded-xl border-t border-white/6 px-2 pb-1 pt-2.5 text-xs font-semibold text-ion transition hover:text-starlight"
      >
        <History size={13} /> Replay how it formed
      </button>
      <button
        onClick={() => useNebula.setState({ panel: 'quiz', selectedId: null })}
        title="Answer questions about your notes; the ones you miss come back sooner"
        className="flex w-full items-center gap-2 rounded-xl px-2 py-1 text-xs font-semibold text-emerald-300 transition hover:text-starlight"
      >
        <GraduationCap size={13} /> Quiz me
        {due > 0 && <span className="ml-auto rounded-full bg-emerald-300/15 px-2 py-0.5 text-[10px] tabular-nums">{due} due</span>}
      </button>
      <button
        onClick={() => useNebula.setState({ panel: 'darkmatter', selectedId: null, highlights: {} })}
        title="Find related constellations with nothing between them, and get ideas for notes that would bridge them"
        className="flex w-full items-center gap-2 rounded-xl px-2 py-1 text-xs font-semibold text-[#B6A6FF] transition hover:text-starlight"
      >
        <Telescope size={13} /> Find dark matter
      </button>
    </nav>
  )
}
