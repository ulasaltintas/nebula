import { db, type Note, type Review } from './db'
import { generate, embed, cosine } from './ai'

const MIN = 60_000
const DAY = 24 * 60 * MIN
/** Leitner boxes: a miss sends a note back to box 0 (see it again in 10 minutes) */
const INTERVALS = [10 * MIN, 1 * DAY, 3 * DAY, 7 * DAY, 21 * DAY, 60 * DAY]
export const MAX_BOX = INTERVALS.length - 1

export const mastery = (r: Review | undefined) => (r ? r.box / MAX_BOX : 0)

/** due notes first (most overdue first), then notes never quizzed, then whatever comes up soonest */
export function pickNext(notes: Note[], reviews: Review[], skip?: string) {
  const now = Date.now()
  const byId = new Map(reviews.map((r) => [r.noteId, r]))
  const usable = notes.filter((n) => n.id !== skip && n.body.length >= 60)
  const due = usable.filter((n) => (byId.get(n.id)?.due ?? Infinity) <= now).sort((a, b) => byId.get(a.id)!.due - byId.get(b.id)!.due)
  if (due.length) return due[0]
  const fresh = usable.filter((n) => !byId.has(n.id))
  if (fresh.length) return fresh[Math.floor(Math.random() * fresh.length)]
  return usable.sort((a, b) => byId.get(a.id)!.due - byId.get(b.id)!.due)[0] ?? null
}

export async function record(noteId: string, correct: boolean) {
  const prev = await db.reviews.get(noteId)
  const box = correct ? Math.min(MAX_BOX, (prev?.box ?? 0) + 1) : 0
  const now = Date.now()
  await db.reviews.put({
    noteId,
    box,
    due: now + INTERVALS[box],
    lastAt: now,
    right: (prev?.right ?? 0) + (correct ? 1 : 0),
    wrong: (prev?.wrong ?? 0) + (correct ? 0 : 1),
  })
}

const noteBlock = (n: Note) => `Title: ${n.title}\n${n.body.slice(0, 700)}`

export async function makeQuestion(note: Note, onToken?: (t: string) => void) {
  const raw = await generate(
    [
      { role: 'system', content: 'You write short quiz questions that help someone remember their own notes.' },
      {
        role: 'user',
        content: `${noteBlock(note)}\n\nWrite one short question that checks the main idea of this note. The answer must be in the note. Do not mention "the note". Reply with the question only.`,
      },
    ],
    (t) => onToken?.(t),
    60,
    true,
  )
  const line = raw.split('\n').map((l) => l.trim()).find((l) => l.length > 8) ?? raw.trim()
  return line.replace(/^(question|q)\s*[:.-]\s*/i, '').replace(/^["']|["']$/g, '')
}

export type Verdict = 'correct' | 'partial' | 'wrong'

/**
 * Grade by meaning first: bge similarity between the answer and the note separates right from wrong
 * answers well (right ones scored 0.71-0.80, wrong ones 0.38-0.57 on a test set), and it is instant.
 * Only answers in the grey zone go to the language model. Either way the reader has the final say.
 */
const SURE_RIGHT = 0.66
const SURE_WRONG = 0.58

export async function grade(note: Note, question: string, answer: string): Promise<{ verdict: Verdict; feedback: string }> {
  if (!answer.trim()) return { verdict: 'wrong', feedback: 'No answer given.' }
  const [av] = await embed([answer], { query: true })
  const sim = cosine(av, note.vec)
  if (sim >= SURE_RIGHT) return { verdict: 'correct', feedback: 'That matches what your note says.' }
  if (sim < SURE_WRONG) return { verdict: 'wrong', feedback: 'That is not what your note says. Compare it below.' }
  const raw = await generate(
    [
      { role: 'system', content: 'You grade quiz answers strictly against the given note. Be brief and fair; wording does not need to match.' },
      {
        role: 'user',
        content: `Note:\n${noteBlock(note)}\n\nQuestion: ${question}\nAnswer given: ${answer}\n\nIs the answer right according to the note? Reply in exactly this format:\nVERDICT: CORRECT, PARTIAL or WRONG\nFEEDBACK: one short sentence`,
      },
    ],
    () => {},
    80,
    true,
  )
  const v = raw.match(/VERDICT:\s*(CORRECT|PARTIAL|WRONG)/i)?.[1]?.toLowerCase() as Verdict | undefined
  // in the grey zone a confident "wrong" from a small model is often mistaken; call it partial
  const verdict: Verdict = v === 'correct' ? 'correct' : 'partial'
  const feedback = v === verdict ? (raw.match(/FEEDBACK:\s*(.+)/i)?.[1]?.trim() ?? '') : 'Part of it is there. Compare with the note below.'
  return { verdict, feedback }
}
