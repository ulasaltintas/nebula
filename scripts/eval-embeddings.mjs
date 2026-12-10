// Compares embedding models by how well k-means recovers the 6 demo themes.
import { pipeline } from '@huggingface/transformers'
import { readFileSync } from 'node:fs'

const src = readFileSync(new URL('../src/lib/seed.ts', import.meta.url), 'utf8')
const notes = []
let theme = -1
for (const line of src.split('\n')) {
  if (line.includes('// ──')) theme++
  const m = line.match(/title: '(.*?)', body: ["'](.*)["'] \},?$/)
  if (m) notes.push({ title: m[1], body: m[2], theme })
}
const k = 6
function kmeans(v, k, seed) {
  let s = seed; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647)
  const d2 = (a, b) => a.reduce((t, x, i) => t + (x - b[i]) ** 2, 0)
  const c = [v[Math.floor(r() * v.length)].slice()]
  while (c.length < k) { const ds = v.map(x => Math.min(...c.map(y => d2(x, y)))); let t = r() * ds.reduce((a, b) => a + b); let i = 0; for (; i < v.length - 1; i++) if ((t -= ds[i]) <= 0) break; c.push(v[i].slice()) }
  let a = []
  for (let it = 0; it < 50; it++) {
    a = v.map(x => c.reduce((b, y, j) => d2(x, y) < d2(x, c[b]) ? j : b, 0))
    for (let j = 0; j < k; j++) { const m = v.filter((_, i) => a[i] === j); if (m.length) c[j] = m[0].map((_, q) => m.reduce((t, x) => t + x[q], 0) / m.length) }
  }
  const inertia = v.reduce((t, x, i) => t + d2(x, c[a[i]]), 0)
  return { a, inertia }
}
const purity = (a) => { let t = 0; for (let j = 0; j < k; j++) { const cnt = {}; a.forEach((x, i) => x === j && (cnt[notes[i].theme] = (cnt[notes[i].theme] ?? 0) + 1)); t += Math.max(0, ...Object.values(cnt)) } return t / a.length }

for (const [id, dtype, prefix] of process.argv.slice(2).map(s => s.split(','))) {
  const ex = await pipeline('feature-extraction', id, { dtype: dtype || 'q8' })
  const t0 = Date.now()
  const out = await ex(notes.map(n => `${prefix ?? ''}${n.title}\n\n${n.body}`), { pooling: id.includes('bge') || id.includes('arctic') ? 'cls' : 'mean', normalize: true })
  const v = out.tolist()
  let best = null
  for (let s = 1; s <= 10; s++) { const r = kmeans(v, k, s * 7919); if (!best || r.inertia < best.inertia) best = r }
  console.log(id.padEnd(45), 'purity', purity(best.a).toFixed(2), `${Date.now() - t0}ms`)
}

// UMAP-then-cluster comparison for the first model given
if (process.env.UMAP) {
  const { UMAP } = await import('umap-js')
  const [id, dtype] = process.argv[2].split(',')
  const ex = await pipeline('feature-extraction', id, { dtype: dtype || 'q8' })
  const v = (await ex(notes.map(n => `${n.title}\n\n${n.body}`), { pooling: id.includes('bge') ? 'cls' : 'mean', normalize: true })).tolist()
  for (const nn of [6, 8, 12]) {
    let s = 42; const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647)
    for (const dims of [3, 8]) {
      const c = new UMAP({ nComponents: dims, nNeighbors: nn, minDist: 0.1, random: rand }).fit(v)
      let best = null
      for (let q = 1; q <= 10; q++) { const r = kmeans(c, k, q * 7919); if (!best || r.inertia < best.inertia) best = r }
      console.log(`umap nn=${nn} dims=${dims}`, 'purity', purity(best.a).toFixed(2))
    }
  }
}

// agglomerative (average / complete linkage on cosine distance)
export function agglomerative(v, k, linkage = 'average') {
  const n = v.length
  const sim = (a, b) => a.reduce((t, x, i) => t + x * b[i], 0)
  const D = v.map((a) => v.map((b) => 1 - sim(a, b)))
  let clusters = v.map((_, i) => [i])
  const dist = (A, B) => {
    const ds = A.flatMap((i) => B.map((j) => D[i][j]))
    return linkage === 'complete' ? Math.max(...ds) : ds.reduce((a, b) => a + b, 0) / ds.length
  }
  while (clusters.length > k) {
    let best = [0, 1, Infinity]
    for (let i = 0; i < clusters.length; i++) for (let j = i + 1; j < clusters.length; j++) { const d = dist(clusters[i], clusters[j]); if (d < best[2]) best = [i, j, d] }
    clusters[best[0]] = clusters[best[0]].concat(clusters[best[1]]); clusters.splice(best[1], 1)
  }
  const a = new Array(n); clusters.forEach((c, ci) => c.forEach((i) => (a[i] = ci))); return a
}
if (process.env.AGG) {
  for (const [id, dtype] of process.argv.slice(2).map(s => s.split(','))) {
    const ex = await pipeline('feature-extraction', id, { dtype: dtype || 'q8' })
    const v = (await ex(notes.map(n => `${n.title}\n\n${n.body}`), { pooling: id.includes('bge') ? 'cls' : 'mean', normalize: true })).tolist()
    for (const l of ['average', 'complete']) console.log(id, 'agglo', l, 'purity', purity(agglomerative(v, k, l)).toFixed(2), 'sizes', Object.values(agglomerative(v, k, l).reduce((m, x) => (m[x] = (m[x] ?? 0) + 1, m), {})).join(','))
  }
}
