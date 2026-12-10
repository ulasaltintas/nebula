import { useEffect, useRef, useState } from 'react'
import { Dices, Pause, Play, RotateCcw, Search } from 'lucide-react'
import Panel from './Panel'
import type { Note } from '../lib/db'
import type { Galaxy } from '../lib/layout'
import { useNebula } from '../store/nebula'
import { search, type Hit } from '../lib/notes'
import { findWormhole } from '../lib/wormhole'
import { cosine, generate, interrupt } from '../lib/ai'

const TOUR_STEP_MS = 3200

/** keep one short phrase: small models like to add preambles, quotes and full stops */
function cleanBridge(raw: string) {
  const line = raw.split('\n').map((l) => l.trim()).find(Boolean) ?? ''
  return line
    .replace(/^["'*\s]+|["'*.\s]+$/g, '')
    .replace(/^(answer|common (theme|idea|thread)|shared (theme|idea)|both( notes)? (are about|share|discuss)|they (both )?share|the (link|connection|idea)( is)?( that)?)[:\s-]*/i, '')
}

export default function WormholePanel({ notes, galaxy }: { notes: Note[]; galaxy: Galaxy }) {
  const wormhole = useNebula((s) => s.wormhole)
  const llmStatus = useNebula((s) => s.llmStatus)
  const byId = new Map(notes.map((n) => [n.id, n]))
  const from = wormhole && byId.get(wormhole.from)
  const [query, setQuery] = useState('')
  const [hits, setHits] = useState<Hit[]>([])
  const [bridges, setBridges] = useState<string[]>([])
  const [noPath, setNoPath] = useState(false)
  const [touring, setTouring] = useState(false)
  const run = useRef(0)

  const colorOf = (id: string) => galaxy.clusters.find((c) => c.index === galaxy.byId.get(id)?.cluster)?.color ?? '#fff'

  // destination search
  useEffect(() => {
    if (!query.trim() || !from) return setHits([])
    const t = setTimeout(async () => setHits((await search(query, notes, 7)).filter((h) => h.note.id !== from.id).slice(0, 6)), 220)
    return () => clearTimeout(t)
  }, [query, notes, from])

  const close = () => {
    run.current++
    interrupt()
    useNebula.setState({ wormhole: null, panel: null, highlights: {} })
  }
  useEffect(() => () => void run.current++, [])

  const open = async (toId: string) => {
    if (!from) return
    const path = findWormhole(notes, from.id, toId)
    setQuery('')
    setHits([])
    setTouring(false)
    if (!path) return setNoPath(true)
    setNoPath(false)
    const ids = path.map((h) => h.id)
    useNebula.setState({
      wormhole: { from: from.id, to: toId, ids, sims: path.map((h) => h.sim), step: null },
      highlights: Object.fromEntries(ids.map((id) => [id, 1])),
    })
    // narrate each hop, one after another (the local model runs one generation at a time)
    const my = ++run.current
    const out: string[] = ids.slice(1).map(() => '')
    setBridges([...out])
    for (let i = 0; i < ids.length - 1; i++) {
      const a = byId.get(ids[i])!
      const b = byId.get(ids[i + 1])!
      try {
        const raw = await generate(
          [
            { role: 'system', content: 'You name the shared theme between two notes in a few words.' },
            {
              role: 'user',
              content: `Note A: "${a.title}"\n${a.body.slice(0, 300)}\n\nNote B: "${b.title}"\n${b.body.slice(0, 300)}\n\nWhat theme do note A and note B share? Reply with one short phrase of 3 to 8 words, for example "trusting whoever is on the network". Reply with the phrase only.`,
            },
          ],
          (text) => {
            if (run.current !== my) return
            out[i] = cleanBridge(text)
            setBridges([...out])
          },
          24,
          true,
        )
        if (run.current !== my) return
        out[i] = cleanBridge(raw) || '…'
      } catch {
        if (run.current !== my) return
        out[i] = 'The model could not explain this jump.'
      }
      setBridges([...out])
    }
  }

  // "surprise me": the note that is furthest away in meaning
  const surprise = () => {
    if (!from) return
    const far = notes.filter((n) => n.id !== from.id).sort((a, b) => cosine(from.vec, a.vec) - cosine(from.vec, b.vec))
    open(far[Math.floor(Math.random() * Math.min(3, far.length))].id)
  }

  // the tour: the camera hops along the path
  useEffect(() => {
    if (!touring || !wormhole?.ids.length) return
    const ids = wormhole.ids
    let step = 0
    const go = () => {
      useNebula.setState((s) => ({
        wormhole: s.wormhole && { ...s.wormhole, step },
        highlights: Object.fromEntries(ids.map((id, i) => [id, i === step ? 1 : 0.4])),
      }))
      step++
    }
    go()
    const t = setInterval(() => {
      if (step >= ids.length) {
        clearInterval(t)
        setTouring(false)
        useNebula.setState((s) => ({
          wormhole: s.wormhole && { ...s.wormhole, step: null },
          highlights: Object.fromEntries(ids.map((id) => [id, 1])),
        }))
        return
      }
      go()
    }, TOUR_STEP_MS)
    return () => clearInterval(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [touring])

  if (!wormhole || !from) return null
  const ids = wormhole.ids
  const picking = !wormhole.to

  return (
    <Panel
      accent="#B6A6FF"
      onClose={close}
      title={
        <>
          <p className="mb-1 text-xs font-semibold text-[#B6A6FF]">Wormhole</p>
          <h2 className="font-display text-2xl font-bold leading-tight text-balance">
            {picking ? `Where should "${from.title}" lead?` : `${ids.length - 1} jumps from ${from.title} to ${byId.get(wormhole.to!)?.title}`}
          </h2>
          {picking && <p className="mt-1 text-xs text-muted">Pick any other note. Nebula finds the chain of ideas that connects them.</p>}
        </>
      }
    >
      <div className="scroll-thin flex-1 overflow-y-auto px-6 pb-6">
        {picking ? (
          <>
            <div className="mt-2 flex items-center gap-2 rounded-xl bg-white/5 px-3 ring-1 ring-white/10 focus-within:ring-haze/70">
              <Search size={15} className="text-muted" />
              <input
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && hits[0] && open(hits[0].note.id)}
                placeholder="Search for the destination"
                aria-label="Destination note"
                className="w-full bg-transparent py-2.5 text-sm outline-none placeholder:text-muted/60"
              />
            </div>
            <ul className="mt-2 space-y-1">
              {hits.map(({ note }) => (
                <li key={note.id}>
                  <button onClick={() => open(note.id)} className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left text-sm transition hover:bg-white/6 hover:text-ion">
                    <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: colorOf(note.id) }} />
                    <span className="truncate">{note.title}</span>
                  </button>
                </li>
              ))}
            </ul>
            <button onClick={surprise} className="mt-3 flex items-center gap-2 rounded-full bg-white/8 px-4 py-2 text-sm font-semibold transition hover:bg-white/15">
              <Dices size={15} className="text-rose" /> Surprise me: go somewhere far
            </button>
            {noPath && <p className="mt-3 text-sm text-rose">No chain of related notes reaches that one yet. Write a note that bridges the two.</p>}
          </>
        ) : (
          <>
            <ol className="relative mt-3">
              {ids.map((id, i) => {
                const n = byId.get(id)
                const current = wormhole.step === i
                return (
                  <li key={id} className="relative pl-7">
                    {i < ids.length - 1 && <span aria-hidden className="absolute left-[7px] top-5 h-[calc(100%-0.75rem)] w-px bg-gradient-to-b from-haze/70 to-haze/10" />}
                    <span
                      aria-hidden
                      className="absolute left-0 top-1.5 h-[15px] w-[15px] rounded-full border-2 transition"
                      style={{ borderColor: colorOf(id), background: current ? colorOf(id) : 'transparent', boxShadow: current ? `0 0 14px ${colorOf(id)}` : undefined }}
                    />
                    <button
                      onClick={() => useNebula.setState((s) => ({ wormhole: s.wormhole && { ...s.wormhole, step: i } }))}
                      onDoubleClick={() => useNebula.getState().select(id)}
                      title="Click to fly there, double-click to open the note"
                      className={`text-left font-display text-[15px] font-bold transition hover:text-ion ${current ? 'text-ion' : ''}`}
                    >
                      {n?.title}
                    </button>
                    {i < ids.length - 1 && (
                      <p className="mb-4 mt-1.5 text-sm leading-snug text-starlight/75">
                        {bridges[i] ? (
                          <>
                            <span className="text-muted">Linked by </span>
                            {bridges[i]}
                          </>
                        ) : (
                          <span className="animate-pulse text-muted">{llmStatus === 'ready' ? 'Finding the thread…' : 'Waking the model to explain this jump…'}</span>
                        )}
                        <span className="ml-1.5 whitespace-nowrap text-[11px] text-muted/70">{Math.round(wormhole.sims[i + 1] * 100)}% similar</span>
                      </p>
                    )}
                  </li>
                )
              })}
            </ol>
            <div className="mt-6 flex flex-wrap gap-2">
              <button onClick={() => setTouring(!touring)} className="flex items-center gap-2 rounded-full bg-starlight px-4 py-2 text-sm font-semibold text-night transition hover:bg-ion">
                {touring ? <Pause size={14} /> : <Play size={14} />} {touring ? 'Pause tour' : 'Take the tour'}
              </button>
              <button
                onClick={() => {
                  run.current++
                  interrupt()
                  setTouring(false)
                  setBridges([])
                  useNebula.setState({ wormhole: { from: from.id, to: null, ids: [], sims: [], step: null }, highlights: {} })
                }}
                className="flex items-center gap-2 rounded-full bg-white/8 px-4 py-2 text-sm font-semibold transition hover:bg-white/15"
              >
                <RotateCcw size={14} /> New destination
              </button>
            </div>
          </>
        )}
      </div>
    </Panel>
  )
}
