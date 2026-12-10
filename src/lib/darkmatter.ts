import type { Note } from './db'
import type { Galaxy } from './layout'
import { cosine, generate } from './ai'

export type Gap = {
  a: number
  b: number
  /** how much emptier the space between the two groups is than the groups are alike */
  score: number
  nearest: { id: string; sim: number }
  /** 3D midpoint between the two constellations, where the dark matter is drawn */
  pos: [number, number, number]
}

const normalize = (v: number[]) => {
  const l = Math.hypot(...v) || 1
  return v.map((x) => x / l)
}

/**
 * A gap is a pair of constellations that are related to each other (centroids close in meaning)
 * while no note sits near the midpoint between them: if the two groups are more alike than any
 * note is to "halfway between", nothing bridges them yet.
 */
export function findGaps(galaxy: Galaxy, notes: Note[], max = 3): Gap[] {
  if (galaxy.clusters.length < 2) return []
  const byId = new Map(notes.map((n) => [n.id, n]))
  const cents = galaxy.clusters.map((c) => {
    const vs = c.ids.map((id) => byId.get(id)?.vec).filter(Boolean) as number[][]
    return normalize(vs[0].map((_, i) => vs.reduce((s, v) => s + v[i], 0)))
  })
  const gaps: Gap[] = []
  for (let i = 0; i < cents.length; i++)
    for (let j = i + 1; j < cents.length; j++) {
      const mid = normalize(cents[i].map((x, k) => x + cents[j][k]))
      let nearest = { id: '', sim: -1 }
      for (const n of notes) {
        const s = cosine(mid, n.vec)
        if (s > nearest.sim) nearest = { id: n.id, sim: s }
      }
      const A = galaxy.clusters[i].center
      const B = galaxy.clusters[j].center
      gaps.push({
        a: galaxy.clusters[i].index,
        b: galaxy.clusters[j].index,
        score: cosine(cents[i], cents[j]) - nearest.sim,
        nearest,
        pos: [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2 + 1.5, (A[2] + B[2]) / 2],
      })
    }
  return gaps.sort((x, y) => y.score - x.score).slice(0, max)
}

/** ask the model for a question worth a note that would bridge the two groups */
export async function suggestBridge(galaxy: Galaxy, notes: Note[], gap: Gap) {
  const byId = new Map(notes.map((n) => [n.id, n]))
  const group = (index: number) => {
    const c = galaxy.clusters.find((c) => c.index === index)!
    return `${c.label}:\n${c.ids.slice(0, 5).map((id) => `- ${byId.get(id)?.title}`).join('\n')}`
  }
  const ask = (greedy: boolean) => generate(
    [
      { role: 'system', content: 'You suggest ideas for new notes that connect different topics someone has written about.' },
      {
        role: 'user',
        content: `Topic A, ${group(gap.a)}\n\nTopic B, ${group(gap.b)}\n\nWhat is one specific question that involves both topic A and topic B, which this person could research and write a note about? Use concrete things from both lists. Reply with the question only, under 14 words.`,
      },
    ],
    () => {},
    40,
    greedy,
  )
  const clean = (raw: string) =>
    (raw.split('\n').map((l) => l.trim()).find(Boolean) ?? '').replace(/^(question|note)\s*[:.-]\s*/i, '').replace(/^["'*#\s]+|["'*\s]+$/g, '')
  // small models sometimes echo the instruction ("…topic A and topic B?"); retry once with sampling
  const echoed = (q: string) => !q || /\btopics? [ab]\b|\bA and B\b/i.test(q)
  let q = clean(await ask(true))
  if (echoed(q)) q = clean(await ask(false))
  return echoed(q) ? '' : q
}
