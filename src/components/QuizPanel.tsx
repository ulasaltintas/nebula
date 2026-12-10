import { useCallback, useEffect, useRef, useState } from 'react'
import Markdown from 'react-markdown'
import { useLiveQuery } from 'dexie-react-hooks'
import { Check, Eye, SkipForward, Sparkles, X } from 'lucide-react'
import Panel from './Panel'
import { db, type Note } from '../lib/db'
import type { Galaxy } from '../lib/layout'
import { useNebula } from '../store/nebula'
import { grade, makeQuestion, pickNext, record, MAX_BOX, type Verdict } from '../lib/quiz'
import { interrupt } from '../lib/ai'

type Phase =
  | { kind: 'asking'; note: Note }
  | { kind: 'answering'; note: Note; question: string }
  | { kind: 'grading'; note: Note; question: string; answer: string }
  | { kind: 'revealed'; note: Note; question: string; answer: string; verdict: Verdict | null; feedback: string }
  | { kind: 'empty' }

const VERDICT_TEXT: Record<Verdict, [string, string]> = {
  correct: ['Looks right', 'text-emerald-300'],
  partial: ['Partly right', 'text-amber-200'],
  wrong: ['Not quite', 'text-rose'],
}

export default function QuizPanel({ notes, galaxy }: { notes: Note[]; galaxy: Galaxy }) {
  const reviews = useLiveQuery(() => db.reviews.toArray(), []) ?? []
  const llmStatus = useNebula((s) => s.llmStatus)
  const [phase, setPhase] = useState<Phase | null>(null)
  const [answer, setAnswer] = useState('')
  const [streak, setStreak] = useState(0)
  // every question/grade gets a run id; results from an older run (or after closing) are dropped
  const run = useRef(0)
  useEffect(() => () => void (run.current++, interrupt(), useNebula.setState({ highlights: {} })), [])

  const now = Date.now()
  const due = reviews.filter((r) => r.due <= now).length
  const learned = reviews.filter((r) => r.box >= 3).length
  const colorOf = (id: string) => galaxy.clusters.find((c) => c.index === galaxy.byId.get(id)?.cluster)?.color ?? '#fff'

  const next = useCallback(
    async (skip?: string) => {
      const id = ++run.current
      const note = pickNext(notes, await db.reviews.toArray(), skip)
      if (id !== run.current) return
      if (!note) return setPhase({ kind: 'empty' })
      setAnswer('')
      setPhase({ kind: 'asking', note })
      useNebula.setState({ highlights: {} })
      try {
        const question = await makeQuestion(note)
        if (id === run.current) setPhase({ kind: 'answering', note, question })
      } catch (e: any) {
        if (id === run.current) setPhase({ kind: 'revealed', note, question: 'The model could not write a question.', answer: '', verdict: null, feedback: String(e?.message ?? e) })
      }
    },
    [notes],
  )
  // first question on open
  useEffect(() => {
    if (!phase) next()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const check = async (giveUp = false) => {
    if (phase?.kind !== 'answering') return
    const { note, question } = phase
    useNebula.setState({ highlights: { [note.id]: 1 } })
    if (giveUp || !answer.trim()) return setPhase({ kind: 'revealed', note, question, answer: '', verdict: null, feedback: '' })
    setPhase({ kind: 'grading', note, question, answer })
    const id = ++run.current
    const g = await grade(note, question, answer).catch(() => ({ verdict: null, feedback: '' }))
    if (id === run.current) setPhase({ kind: 'revealed', note, question, answer, verdict: g.verdict, feedback: g.feedback })
  }

  const settle = async (correct: boolean) => {
    if (phase?.kind !== 'revealed') return
    await record(phase.note.id, correct)
    setStreak((s) => (correct ? s + 1 : 0))
    next(phase.note.id)
  }

  // keyboard: Enter = check / accept the suggested grade
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key !== 'Enter' || e.shiftKey) return
    e.preventDefault()
    if (phase?.kind === 'answering') check()
  }
  useEffect(() => {
    if (phase?.kind !== 'revealed') return
    const h = (e: KeyboardEvent) => {
      if (e.key === 'Enter') settle(phase.verdict === 'correct')
      if (e.key === '1') settle(true)
      if (e.key === '2') settle(false)
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase])

  const note = phase && 'note' in phase ? phase.note : null
  const review = note && reviews.find((r) => r.noteId === note.id)

  return (
    <Panel
      accent="#8CF5B5"
      onClose={() => useNebula.setState({ panel: null })}
      title={
        <>
          <p className="mb-1 text-xs font-semibold text-emerald-300">Quiz me</p>
          <h2 className="font-display text-2xl font-bold leading-tight">How well do you know your notes?</h2>
          <p className="mt-1 text-xs text-muted">
            {due} due now, {learned} learned of {notes.length}
            {streak > 1 ? `, ${streak} in a row` : ''}
          </p>
        </>
      }
    >
      <div className="scroll-thin flex-1 overflow-y-auto px-6 pb-6">
        {phase?.kind === 'empty' && <p className="mt-4 text-sm text-muted">Write a few longer notes first. Quiz questions need something to ask about.</p>}

        {note && (
          <div className="mt-3 rounded-2xl bg-white/5 p-4 ring-1 ring-white/8">
            <p className="mb-2 flex items-center gap-2 text-[11px] text-muted">
              <span className="h-2 w-2 rounded-full" style={{ background: colorOf(note.id), boxShadow: `0 0 8px ${colorOf(note.id)}` }} />
              {galaxy.clusters.find((c) => c.index === galaxy.byId.get(note.id)?.cluster)?.label}
              {review ? `, box ${review.box + 1} of ${MAX_BOX + 1}` : ', new'}
            </p>
            {phase?.kind === 'asking' ? (
              <p className="flex items-center gap-2 text-sm text-muted">
                <Sparkles size={14} className="animate-pulse text-emerald-300" />
                {llmStatus === 'ready' ? 'Writing a question…' : 'Waking the model to write your first question…'}
              </p>
            ) : (
              <p className="font-display text-lg font-bold leading-snug text-balance">{phase && 'question' in phase ? phase.question : ''}</p>
            )}
          </div>
        )}

        {phase?.kind === 'answering' && (
          <>
            <textarea
              autoFocus
              value={answer}
              onChange={(e) => setAnswer(e.target.value)}
              onKeyDown={onKey}
              rows={3}
              placeholder="Answer in your own words"
              aria-label="Your answer"
              className="scroll-thin mt-3 w-full resize-none rounded-xl bg-white/5 p-3 text-[15px] leading-relaxed outline-none ring-1 ring-white/10 placeholder:text-muted/60 focus:ring-emerald-300/60"
            />
            <div className="mt-2 flex flex-wrap gap-2">
              <button onClick={() => check()} disabled={!answer.trim()} className="flex items-center gap-2 rounded-full bg-starlight px-4 py-2 text-sm font-semibold text-night transition hover:bg-emerald-200 disabled:opacity-50">
                <Check size={14} /> Check answer
              </button>
              <button onClick={() => check(true)} className="flex items-center gap-2 rounded-full bg-white/8 px-4 py-2 text-sm font-semibold transition hover:bg-white/15">
                <Eye size={14} /> Show me
              </button>
              <button onClick={() => next(note?.id)} className="ml-auto flex items-center gap-2 rounded-full px-3 py-2 text-sm text-muted transition hover:text-starlight" title="Skip this question">
                <SkipForward size={14} /> Skip
              </button>
            </div>
          </>
        )}

        {phase?.kind === 'grading' && (
          <p className="mt-4 flex items-center gap-2 text-sm text-muted">
            <Sparkles size={14} className="animate-pulse text-emerald-300" /> Checking your answer against the note…
          </p>
        )}

        {phase?.kind === 'revealed' && (
          <>
            {phase.answer && (
              <div className="mt-4 text-sm">
                <p className="text-muted">You said</p>
                <p className="mt-0.5 text-starlight/90">{phase.answer}</p>
                {phase.verdict && (
                  <p className="mt-2">
                    <span className={`font-semibold ${VERDICT_TEXT[phase.verdict][1]}`}>{VERDICT_TEXT[phase.verdict][0]}.</span>{' '}
                    <span className="text-starlight/80">{phase.feedback}</span>
                  </p>
                )}
              </div>
            )}
            <div className="mt-4 border-l-2 pl-3" style={{ borderColor: colorOf(phase.note.id) }}>
              <p className="font-display text-sm font-bold">{phase.note.title}</p>
              <div className="prose-nebula mt-1 text-sm text-starlight/80">
                <Markdown>{phase.note.body}</Markdown>
              </div>
            </div>
            <p className="mt-5 text-xs text-muted">{phase.answer ? 'Did you know it? The AI’s call is a suggestion; yours counts.' : 'Did you know it?'}</p>
            <div className="mt-2 flex gap-2">
              <button
                onClick={() => settle(true)}
                className={`flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition ${phase.verdict === 'correct' ? 'bg-emerald-300 text-night hover:bg-emerald-200' : 'bg-white/8 hover:bg-white/15'}`}
              >
                <Check size={14} /> Got it <kbd className="text-[10px] opacity-60">1</kbd>
              </button>
              <button
                onClick={() => settle(false)}
                className={`flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition ${phase.verdict !== 'correct' ? 'bg-rose/80 text-night hover:bg-rose' : 'bg-white/8 hover:bg-white/15'}`}
              >
                <X size={14} /> Missed it <kbd className="text-[10px] opacity-60">2</kbd>
              </button>
            </div>
          </>
        )}
      </div>
    </Panel>
  )
}
