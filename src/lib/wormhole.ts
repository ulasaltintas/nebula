import type { Note } from './db'
import { cosine } from './ai'

export type Hop = { id: string; sim: number }

/**
 * Finds a chain of notes that leads from one idea to another through the semantic graph.
 * Each note links to its k nearest neighbours; an edge costs (1 - cosine)^2, so several small,
 * sensible steps beat one big leap. Plain Dijkstra: fine for a few thousand notes.
 */
export function findWormhole(notes: Note[], fromId: string, toId: string, k = 6): Hop[] | null {
  const n = notes.length
  const idx = new Map(notes.map((note, i) => [note.id, i]))
  const a = idx.get(fromId)
  const b = idx.get(toId)
  if (a === undefined || b === undefined || a === b) return null

  const sim: number[][] = notes.map((x) => notes.map((y) => cosine(x.vec, y.vec)))
  // symmetric kNN graph
  const adj: Set<number>[] = notes.map(() => new Set())
  for (let i = 0; i < n; i++) {
    const order = [...Array(n).keys()].filter((j) => j !== i).sort((p, q) => sim[i][q] - sim[i][p])
    for (const j of order.slice(0, k)) adj[i].add(j), adj[j].add(i)
  }

  const dist = new Array(n).fill(Infinity)
  const prev = new Array(n).fill(-1)
  const done = new Array(n).fill(false)
  dist[a] = 0
  for (;;) {
    let u = -1
    for (let i = 0; i < n; i++) if (!done[i] && dist[i] < Infinity && (u === -1 || dist[i] < dist[u])) u = i
    if (u === -1 || u === b) break
    done[u] = true
    for (const v of adj[u]) {
      const d = dist[u] + (1 - sim[u][v]) ** 2
      if (d < dist[v]) (dist[v] = d), (prev[v] = u)
    }
  }
  if (dist[b] === Infinity) return null

  const path: number[] = []
  for (let u = b; u !== -1; u = prev[u]) path.unshift(u)
  return path.map((i, s) => ({ id: notes[i].id, sim: s === 0 ? 1 : sim[path[s - 1]][i] }))
}
