import { UMAP } from 'umap-js'
import type { Note } from './db'

export const CLUSTER_COLORS = ['#7FE3F0', '#F2A7C3', '#B6A6FF', '#FFD48A', '#8CF5B5', '#FF8E7A', '#9CC3FF', '#E8B8FF']

export type Star = { id: string; pos: [number, number, number]; cluster: number; size: number }
export type Cluster = {
  index: number
  label: string
  /** best zero-shot topic names, most likely first */
  candidates: string[]
  keywords: string[]
  color: string
  center: [number, number, number]
  ids: string[]
}
export type TopicVec = { label: string; vec: number[] }
export type Galaxy = { stars: Star[]; clusters: Cluster[]; byId: Map<string, Star> }

/** deterministic PRNG so the galaxy keeps its shape between reloads */
function mulberry32(seed: number) {
  return () => {
    seed |= 0
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function kmeans(vecs: number[][], k: number, rand: () => number) {
  const n = vecs.length
  const d = vecs[0].length
  // k-means++ init
  const cents: number[][] = [vecs[Math.floor(rand() * n)].slice()]
  const dist2 = (a: number[], b: number[]) => {
    let s = 0
    for (let i = 0; i < d; i++) s += (a[i] - b[i]) ** 2
    return s
  }
  while (cents.length < k) {
    const ds = vecs.map((v) => Math.min(...cents.map((c) => dist2(v, c))))
    const sum = ds.reduce((a, b) => a + b, 0)
    let r = rand() * sum
    let idx = 0
    for (; idx < n - 1; idx++) if ((r -= ds[idx]) <= 0) break
    cents.push(vecs[idx].slice())
  }
  let assign = new Array(n).fill(0)
  for (let iter = 0; iter < 40; iter++) {
    const next = vecs.map((v) => {
      let best = 0
      let bd = Infinity
      cents.forEach((c, ci) => {
        const dd = dist2(v, c)
        if (dd < bd) (bd = dd), (best = ci)
      })
      return best
    })
    const changed = next.some((a, i) => a !== assign[i])
    assign = next
    for (let c = 0; c < k; c++) {
      const members = vecs.filter((_, i) => assign[i] === c)
      if (!members.length) continue
      for (let j = 0; j < d; j++) cents[c][j] = members.reduce((s, m) => s + m[j], 0) / members.length
    }
    if (!changed) break
  }
  return assign
}

const STOP = new Set(
  'none level problems problem thing first start best always never often every main real most real good great part the a an and or of to in on for with is are was were be been it its this that these those as at by from into about over not no but if then than so such can could should would will just also very more most some any each other our your their my we you they i he she them his her what which who when where why how all both few many much own same too only do does did done have has had having get got make made use used using one two new via like up out off may might must there here while within without per across between through during before after above below again further once lets let s t don isn didn wasn doesn note notes idea ideas thing things way really still even well need want'.split(
    ' ',
  ),
)

function keywords(notes: Note[], groups: number[][], top = 3) {
  const tok = (s: string) => s.toLowerCase().match(/[a-zäöüß][a-zäöüß0-9+#-]{2,}/g)?.filter((w) => !STOP.has(w)) ?? []
  const docs = notes.map((n) => tok(`${n.title} ${n.title} ${n.body}`))
  const df = new Map<string, number>()
  groups.forEach((g) => {
    const seen = new Set(g.flatMap((i) => docs[i]))
    seen.forEach((w) => df.set(w, (df.get(w) ?? 0) + 1))
  })
  return groups.map((g) => {
    const tf = new Map<string, number>()
    g.forEach((i) => docs[i].forEach((w) => tf.set(w, (tf.get(w) ?? 0) + 1)))
    return [...tf.entries()]
      .map(([w, c]) => [w, c * Math.log(1 + groups.length / (df.get(w) ?? 1))] as const)
      .sort((a, b) => b[1] - a[1])
      .slice(0, top)
      .map(([w]) => w)
  })
}

export function buildGalaxy(notes: Note[], names: Record<string, string> = {}, topics: TopicVec[] = []): Galaxy {
  // stable order -> the same notes always produce the same sky
  notes = [...notes].sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id))
  const n = notes.length
  if (!n) return { stars: [], clusters: [], byId: new Map() }
  const rand = mulberry32(1337)
  const vecs = notes.map((x) => x.vec)

  let coords: number[][]
  if (n < 6) {
    coords = notes.map((_, i) => {
      const a = (i / n) * Math.PI * 2
      return [Math.cos(a) * 4, (rand() - 0.5) * 2, Math.sin(a) * 4]
    })
  } else {
    const umap = new UMAP({ nComponents: 3, nNeighbors: Math.min(8, n - 1), minDist: 0.3, spread: 1.4, random: rand })
    coords = umap.fit(vecs)
  }
  // center + scale to a comfy radius
  const mean = [0, 1, 2].map((j) => coords.reduce((s, c) => s + c[j], 0) / n)
  coords = coords.map((c) => c.map((v, j) => v - mean[j]))
  const maxR = Math.max(...coords.map((c) => Math.hypot(c[0], c[1], c[2])), 1e-6)
  coords = coords.map((c) => c.map((v) => (v / maxR) * 14))
  // flatten slightly on Y so it reads like a galactic disc
  coords = coords.map(([x, y, z]) => [x, y * 0.55, z])

  // cluster in the projected space: constellations stay spatially coherent
  const k = Math.max(1, Math.min(CLUSTER_COLORS.length, Math.round(Math.sqrt(n))))
  const assign = n <= k ? notes.map((_, i) => i) : kmeans(coords, k, mulberry32(7))
  const groups: number[][] = Array.from({ length: k }, () => [])
  assign.forEach((c, i) => groups[c]?.push(i))
  const kw = keywords(notes, groups, 2)

  const stars: Star[] = notes.map((note, i) => ({
    id: note.id,
    pos: coords[i] as [number, number, number],
    cluster: assign[i],
    size: 0.7 + Math.min(1.3, note.body.length / 900),
  }))

  const candidates = topicCandidates(groups, vecs, topics)

  const clusters: Cluster[] = groups
    .map((g, ci) => {
      const center = [0, 1, 2].map((j) => g.reduce((s, i) => s + coords[i][j], 0) / Math.max(1, g.length)) as [number, number, number]
      const ids = g.map((i) => notes[i].id)
      const sig = clusterSignature(ids)
      return {
        index: ci,
        label: names[sig] ?? candidates[ci]?.[0] ?? kw[ci].join(' / '),
        candidates: candidates[ci] ?? [],
        keywords: kw[ci],
        color: CLUSTER_COLORS[ci % CLUSTER_COLORS.length],
        center,
        ids,
      }
    })
    .filter((c) => c.ids.length)

  return { stars, clusters, byId: new Map(stars.map((s) => [s.id, s])) }
}

/** stable key for a cluster's membership, used to cache AI-generated names */
export const clusterSignature = (ids: string[]) => [...ids].sort().join('|')

/**
 * Zero-shot labels: score every topic against each cluster centroid, then hand out
 * the best (cluster, topic) pairs greedily so no two constellations share a name.
 */
function topicCandidates(groups: number[][], vecs: number[][], topics: TopicVec[]): string[][] {
  if (!topics.length) return []
  const dims = vecs[0].length
  const scores = groups.map((g) => {
    const c = new Array(dims).fill(0)
    g.forEach((i) => vecs[i].forEach((v, j) => (c[j] += v)))
    const norm = Math.hypot(...c) || 1
    return topics.map((t) => t.vec.reduce((s, v, j) => s + (v * c[j]) / norm, 0))
  })
  // hubness correction: topics that match every cluster (e.g. "Ideas") lose their edge
  if (groups.length > 2)
    topics.forEach((_, ti) => {
      const mean = scores.reduce((s, row) => s + row[ti], 0) / scores.length
      scores.forEach((row) => (row[ti] -= mean * 0.6))
    })
  const ranked = scores.map((row) =>
    row
      .map((s, ti) => [s, ti] as const)
      .sort((a, b) => b[0] - a[0])
      .map(([, ti]) => topics[ti].label),
  )
  const pairs = scores.flatMap((row, ci) => row.map((s, ti) => [s, ci, ti] as const)).sort((a, b) => b[0] - a[0])
  const best: (string | undefined)[] = []
  const used = new Set<number>()
  for (const [, ci, ti] of pairs) {
    if (best[ci] !== undefined || used.has(ti)) continue
    best[ci] = topics[ti].label
    used.add(ti)
  }
  return ranked.map((r, ci) => [best[ci]!, ...r.filter((l) => l !== best[ci])].slice(0, 6))
}
