import { useEffect, useMemo, useState } from 'react'
import { PenLine, Sparkles } from 'lucide-react'
import Panel from './Panel'
import type { Note } from '../lib/db'
import type { Galaxy } from '../lib/layout'
import { useNebula } from '../store/nebula'
import { findGaps, suggestBridge } from '../lib/darkmatter'
import { interrupt } from '../lib/ai'

export default function DarkMatterPanel({ notes, galaxy }: { notes: Note[]; galaxy: Galaxy }) {
  const gaps = useMemo(() => findGaps(galaxy, notes), [galaxy, notes])
  const [ideas, setIdeas] = useState<(string | null)[]>([])
  const [active, setActive] = useState(0)
  const llmStatus = useNebula((s) => s.llmStatus)
  const byId = new Map(notes.map((n) => [n.id, n]))
  const cluster = (i: number) => galaxy.clusters.find((c) => c.index === i)!

  // show the gaps in the sky and fly to the first one
  useEffect(() => {
    useNebula.setState((s) => ({
      darkSpots: gaps.map((g, i) => ({ pos: g.pos, active: i === active })),
      focusPoint: gaps[active]?.pos ?? null,
      focusTick: s.focusTick + 1,
      activeCluster: null,
    }))
  }, [gaps, active])
  useEffect(() => () => void (interrupt(), useNebula.setState({ darkSpots: [], focusPoint: null })), [])

  // one suggestion per gap, one after another
  useEffect(() => {
    let alive = true
    const out: (string | null)[] = gaps.map(() => null)
    setIdeas([...out])
    ;(async () => {
      for (let i = 0; i < gaps.length; i++) {
        const idea = await suggestBridge(galaxy, notes, gaps[i]).catch(() => '')
        if (!alive) return
        out[i] = idea || `Where ${cluster(gaps[i].a).label} meets ${cluster(gaps[i].b).label}`
        setIdeas([...out])
      }
    })()
    return () => void (alive = false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gaps])

  const write = (i: number) => {
    const g = gaps[i]
    const A = cluster(g.a).label
    const B = cluster(g.b).label
    useNebula.setState({
      newDraft: { title: ideas[i] ?? '', body: `Connects ${A} and ${B}.\n\n` },
      panel: 'new',
    })
  }

  return (
    <Panel
      accent="#6B5BD6"
      onClose={() => useNebula.setState({ panel: null })}
      title={
        <>
          <p className="mb-1 text-xs font-semibold text-[#B6A6FF]">Dark matter</p>
          <h2 className="font-display text-2xl font-bold leading-tight text-balance">The empty space between your ideas</h2>
          <p className="mt-1 text-xs text-muted">Pairs of constellations that are related, with no note bridging them yet. The vortexes in the sky mark where a bridging note would land.</p>
        </>
      }
    >
      <div className="scroll-thin flex-1 space-y-3 overflow-y-auto px-6 pb-6 pt-2">
        {gaps.length === 0 && <p className="text-sm text-muted">You need at least two constellations for dark matter to appear.</p>}
        {gaps.map((g, i) => {
          const A = cluster(g.a)
          const B = cluster(g.b)
          const on = i === active
          return (
            <div
              key={`${g.a}-${g.b}`}
              onMouseEnter={() => setActive(i)}
              onFocus={() => setActive(i)}
              className={`rounded-2xl p-4 ring-1 transition ${on ? 'bg-white/8 ring-haze/50' : 'bg-white/4 ring-white/8'}`}
            >
              <p className="flex flex-wrap items-center gap-x-2 text-sm font-semibold">
                <span style={{ color: A.color }}>{A.label}</span>
                <span className="text-muted" aria-label="and">↔</span>
                <span style={{ color: B.color }}>{B.label}</span>
              </p>
              <p className="mt-1 text-[11px] text-muted">
                Closest note to the middle: {byId.get(g.nearest.id)?.title} ({Math.round(g.nearest.sim * 100)}%)
              </p>
              <p className="mt-3 font-display text-[17px] font-bold leading-snug">
                {ideas[i] ?? (
                  <span className="flex items-center gap-2 font-sans text-sm font-normal text-muted">
                    <Sparkles size={14} className="animate-pulse text-haze" />
                    {llmStatus === 'ready' ? 'Looking for a question that links them…' : 'Waking the model to suggest a bridge…'}
                  </span>
                )}
              </p>
              <button
                onClick={() => write(i)}
                disabled={ideas[i] === null}
                className="mt-3 flex items-center gap-2 rounded-full bg-white/10 px-4 py-2 text-sm font-semibold transition hover:bg-white/20 disabled:opacity-50"
              >
                <PenLine size={14} className="text-haze" /> Write this note
              </button>
            </div>
          )
        })}
      </div>
    </Panel>
  )
}
