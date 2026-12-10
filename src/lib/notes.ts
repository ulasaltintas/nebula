import { db, noteText, type Note } from './db'
import { embed, cosine } from './ai'
import { SEED } from './seed'
import { TOPICS } from './topics'
import { useNebula } from '../store/nebula'
import type { TopicVec } from './layout'

const uid = () => crypto.randomUUID()

export async function addNotes(items: { title: string; body: string; source?: string }[]) {
  const vecs = await embed(items.map(noteText))
  const now = Date.now()
  const notes: Note[] = items.map((it, i) => ({
    id: uid(),
    title: it.title.trim() || 'Untitled',
    body: it.body.trim(),
    source: it.source,
    createdAt: now + i,
    updatedAt: now + i,
    vec: vecs[i],
  }))
  await db.notes.bulkPut(notes)
  return notes
}

export async function updateNote(id: string, patch: { title: string; body: string }) {
  const [vec] = await embed([noteText(patch)])
  await db.notes.update(id, { ...patch, vec, updatedAt: Date.now() })
}

export const deleteNote = (id: string) => Promise.all([db.notes.delete(id), db.reviews.delete(id)])

/** bump when the embedding model changes: stored vectors get recomputed on next boot */
const EMBED_VERSION = 'bge-small-en-v1.5'

async function reembedIfStale() {
  const v = await db.meta.get('embedVersion')
  if (v?.value === EMBED_VERSION) return
  const all = await db.notes.toArray()
  if (all.length) {
    const vecs = await embed(all.map(noteText))
    await db.notes.bulkPut(all.map((n, i) => ({ ...n, vec: vecs[i] })))
  }
  await db.meta.bulkPut([
    { key: 'embedVersion', value: EMBED_VERSION },
    { key: 'clusterNames', value: {} },
  ])
}

let seeding: Promise<void> | null = null
export function seedIfEmpty() {
  // guarded so React StrictMode's double effect can't seed twice
  seeding ??= (async () => {
    await reembedIfStale()
    const seeded = await db.meta.get('seeded')
    if (seeded || (await db.notes.count())) return
    await addNotes(SEED.map((s) => ({ ...s, source: 'demo' })))
    await db.meta.put({ key: 'seeded', value: true })
  })()
  return seeding
}

export type Hit = { note: Note; score: number }

// Words that describe the request, not the topic. Left in, "my notes" pulls in notes *about* notes.
const META =
  /\b(please|can you|could you|summari[sz]e|sum up|give me|tell me( about)?|what do i (know|have|think)( about| on)?|what are|explain|based on|according to|from|in|my|all|the|notes?|on|about|regarding|how|what is|what|is|are|does|do|did|work|works|working|a|an)\b/gi
// The small embedding model knows the spelled-out terms far better than the acronyms.
const EXPAND: Record<string, string> = {
  llm: 'large language model',
  llms: 'large language models',
  ml: 'machine learning',
  ai: 'artificial intelligence',
  nlp: 'natural language processing',
  ot: 'operational technology industrial control',
  ics: 'industrial control systems',
  iot: 'internet of things',
  k8s: 'kubernetes',
}
const STOP = new Set(['the', 'and', 'for', 'with', 'what', 'how', 'does', 'work', 'works', 'about', 'notes', 'note', 'know', 'my', 'are', 'is'])

/** turns "Summarize my notes on how LLMs work" into "large language models work" */
export function focusQuery(query: string) {
  const expanded = query.replace(/[A-Za-z0-9]+/g, (w) => EXPAND[w.toLowerCase()] ?? w)
  const focused = expanded.replace(/[?!.]/g, ' ').replace(META, ' ').replace(/\s+/g, ' ').trim()
  return focused.length >= 3 ? focused : expanded
}

export async function search(query: string, notes: Note[], k = 8): Promise<Hit[]> {
  if (!query.trim() || !notes.length) return []
  const focused = focusQuery(query)
  const [q] = await embed([focused], { query: true })
  // hybrid: semantic + small lexical bonus so exact words still matter
  const words = focused.toLowerCase().split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w))
  return notes
    .map((note) => {
      const hay = `${note.title} ${note.body}`.toLowerCase()
      const lex = words.length ? words.filter((w) => hay.includes(w)).length / words.length : 0
      return { note, score: cosine(q, note.vec) + lex * 0.08 }
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, k)
}

/**
 * bge-small squeezes every note into a narrow score band (~0.5-0.7), so a fixed threshold lets
 * everything through. Keep only notes close to the best match instead.
 */
export function keepRelevant(hits: Hit[], max: number, gap = 0.07, min = 1) {
  const top = hits[0]?.score ?? 0
  return hits.filter((h, i) => i < min || h.score >= top - gap).slice(0, max)
}

export function related(note: Note, notes: Note[], k = 5): Hit[] {
  return notes
    .filter((n) => n.id !== note.id)
    .map((n) => ({ note: n, score: cosine(note.vec, n.vec) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, k)
}

export async function importFiles(files: File[]) {
  const set = (importStatus: string | null) => useNebula.setState({ importStatus })
  const items: { title: string; body: string; source?: string }[] = []
  try {
    for (const f of files) {
      if (/\.(md|markdown|txt)$/i.test(f.name) && f.size < 2_000_000) {
        const text = await f.text()
        const h1 = text.match(/^#\s+(.+)$/m)?.[1]
        const title = h1 ?? f.name.replace(/\.[^.]+$/, '')
        const body = h1 ? text.replace(/^#\s+.+$/m, '').trim() : text
        items.push({ title, body, source: f.name })
      } else if (/\.pdf$/i.test(f.name) && f.size < 60_000_000) {
        set(`Reading ${f.name}…`)
        const { pdfToSections } = await import('./pdf')
        const secs = await pdfToSections(f)
        if (!secs.length) set(`${f.name} has no text layer (a scanned PDF?). Nothing imported.`)
        items.push(...secs)
      }
    }
    if (!items.length) return []
    set(`Placing ${items.length} new star${items.length > 1 ? 's' : ''}…`)
    const added = await addNotes(items)
    set(null)
    return added
  } catch (e: any) {
    set(`Import failed: ${e?.message ?? e}`)
    return []
  } finally {
    setTimeout(() => {
      if (!/^(Reading|Placing)/.test(useNebula.getState().importStatus ?? '')) set(null)
    }, 6000)
  }
}

/** topic vocabulary embeddings, computed once per embedding model and cached */
export async function getTopicVecs(): Promise<TopicVec[]> {
  const key = `topics:${EMBED_VERSION}:${TOPICS.length}`
  const cached = (await db.meta.get(key))?.value as TopicVec[] | undefined
  if (cached) return cached
  const vecs = await embed(TOPICS, { query: true })
  const out = TOPICS.map((label, i) => ({ label, vec: vecs[i] }))
  await db.meta.put({ key, value: out })
  return out
}
