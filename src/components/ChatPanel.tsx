import { useEffect, useRef, useState } from 'react'
import Markdown from 'react-markdown'
import { create } from 'zustand'
import { ArrowUp, Square, Sparkles } from 'lucide-react'
import Panel from './Panel'
import type { Note } from '../lib/db'
import { useNebula } from '../store/nebula'
import { generate, interrupt, type ChatMsg } from '../lib/ai'
import { keepRelevant, search, type Hit } from '../lib/notes'

type Turn = { role: 'user' | 'assistant'; content: string; sources?: { id: string; title: string }[]; tps?: number; pending?: boolean }

const useChat = create<{ turns: Turn[]; busy: boolean }>(() => ({ turns: [], busy: false }))

const SYSTEM = `You are Nebula, an assistant that answers questions from the user's personal notes.
Write one answer to the question that combines what the notes say. Do not walk through the notes one by one, and skip notes that do not help answer it.
Cite the notes you use inline like [1] or [2][3] right after the claim they support. Never invent note numbers.
Only state what the notes say. If they do not cover part of the question, say so in one short sentence.
Be concise: a short paragraph or a tight list.`

function buildContext(hits: Hit[], perNote: number) {
  return hits.map((h, i) => `[${i + 1}] ${h.note.title}\n${h.note.body.slice(0, perNote)}`).join('\n\n')
}

export async function ask(question: string, notes: Note[]) {
  const { turns, busy } = useChat.getState()
  if (busy || !question.trim()) return
  // claim the chat before any await: a second call (e.g. StrictMode running the draft effect
  // twice) would otherwise slip past the check and stream a second answer into the same bubble
  useChat.setState({ busy: true })
  try {
    await answer(question, notes, turns)
  } finally {
    useChat.setState({ busy: false })
  }
}

async function answer(question: string, notes: Note[], turns: Turn[]) {
  // Claude has a far bigger context window than the local model, so it gets more and longer notes
  const big = useNebula.getState().llmChoice === 'claude'
  const hits = keepRelevant(await search(question, notes, 8), big ? 8 : 4, big ? 0.1 : 0.07)
  const top = hits[0]?.score ?? 1
  useNebula.setState({ highlights: Object.fromEntries(hits.map((h) => [h.note.id, Math.max(0.3, h.score / top)])) })

  const sources = hits.map((h) => ({ id: h.note.id, title: h.note.title }))
  const history: ChatMsg[] = turns.slice(-4).map((t) => ({ role: t.role, content: t.content }))
  const messages: ChatMsg[] = [
    { role: 'system', content: SYSTEM },
    ...history,
    {
      role: 'user',
      content: `Question: ${question}\n\nNotes:\n${buildContext(hits, big ? 4000 : 700)}\n\nAnswer the question "${question}" in one combined answer, citing notes like [1].`,
    },
  ]
  useChat.setState({
    turns: [...turns, { role: 'user', content: question }, { role: 'assistant', content: '', sources, pending: true }],
  })
  const patchLast = (p: Partial<Turn>) =>
    useChat.setState((s) => {
      const t = [...s.turns]
      t[t.length - 1] = { ...t[t.length - 1], ...p }
      return { turns: t }
    })
  try {
    const text = await generate(messages, (content, tps) => patchLast({ content, tps }), 600)
    patchLast({ content: text, pending: false })
  } catch (e: any) {
    patchLast({ content: `The model stopped with an error: ${e?.message ?? e}`, pending: false })
  }
}

/** turn [n] markers into links the markdown renderer can show as chips */
const linkCitations = (s: string) => s.replace(/\[(\d{1,2})\](?!\()/g, '[$1](#cite-$1)')

function Answer({ turn }: { turn: Turn }) {
  const select = useNebula((s) => s.select)
  return (
    <div className={`prose-nebula text-[15px] text-starlight/90 ${turn.pending ? 'caret' : ''}`}>
      <Markdown
        components={{
          a: ({ href, children }) => {
            const m = href?.match(/^#cite-(\d+)$/)
            const src = m && turn.sources?.[Number(m[1]) - 1]
            if (!src) return <span>{children}</span>
            return (
              <button
                onClick={() => select(src.id)}
                onMouseEnter={() => useNebula.setState({ hoverId: src.id })}
                onMouseLeave={() => useNebula.setState({ hoverId: null })}
                title={src.title}
                className="mx-0.5 inline-grid h-5 min-w-5 place-items-center rounded-full bg-ion/15 px-1.5 align-[2px] text-[11px] font-bold text-ion transition hover:bg-ion hover:text-night"
              >
                {m![1]}
              </button>
            )
          },
        }}
      >
        {linkCitations(turn.content)}
      </Markdown>
    </div>
  )
}

const SUGGESTIONS = ['What do I know about securing industrial networks?', 'Summarize my notes on how LLMs work', 'Plan a weekend based on my Munich notes']

export default function ChatPanel({ notes }: { notes: Note[] }) {
  const { turns, busy } = useChat()
  const { llmStatus, chatDraft, llmChoice } = useNebula()
  const [input, setInput] = useState('')
  const scroller = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (chatDraft) {
      useNebula.setState({ chatDraft: null })
      ask(chatDraft, notes)
    }
  }, [chatDraft, notes])

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: 'smooth' })
  }, [turns])

  const send = () => {
    const q = input
    setInput('')
    ask(q, notes)
  }
  const last = turns[turns.length - 1]

  return (
    <Panel
      onClose={() => useNebula.setState({ panel: null, highlights: {} })}
      title={
        <>
          <h2 className="font-display text-2xl font-bold">Ask your notes</h2>
          <p className="mt-1 text-xs text-muted">{llmChoice === 'claude'
              ? 'Big brain mode: Claude answers, and the notes that match your question are sent to Anthropic.'
              : 'Answers come from a model running on your device. Nothing leaves this browser.'}
          </p>
        </>
      }
    >
      <div ref={scroller} className="scroll-thin flex-1 space-y-5 overflow-y-auto px-6 py-3">
        {!turns.length && (
          <div className="space-y-2 pt-2">
            {SUGGESTIONS.map((s) => (
              <button key={s} onClick={() => ask(s, notes)} className="block w-full rounded-2xl border border-white/8 px-4 py-3 text-left text-sm text-starlight/85 transition hover:border-ion/40 hover:text-ion">
                {s}
              </button>
            ))}
          </div>
        )}
        {turns.map((t, i) =>
          t.role === 'user' ? (
            <div key={i} className="ml-10 rounded-2xl rounded-br-md bg-white/8 px-4 py-2.5 text-[15px]">
              {t.content}
            </div>
          ) : (
            <div key={i}>
              {t.pending && !t.content ? (
                <p className="flex items-center gap-2 text-sm text-muted">
                  <Sparkles size={14} className="animate-pulse text-rose" />
                  {llmChoice === 'claude' ? 'Claude is thinking…' : llmStatus === 'ready' ? 'Reading the stars…' : 'Waking the local model first. This happens once per session.'}
                </p>
              ) : (
                <Answer turn={t} />
              )}
              {!!t.sources?.length && !t.pending && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {t.sources.map((s, j) => (
                    <button key={s.id} onClick={() => useNebula.getState().select(s.id)} className="max-w-full truncate rounded-full border border-white/10 px-2.5 py-1 text-xs text-muted transition hover:border-ion/50 hover:text-ion">
                      {j + 1}. {s.title}
                    </button>
                  ))}
                </div>
              )}
              {t.tps && !t.pending ? <p className="mt-1 text-[11px] text-muted/60">{t.tps.toFixed(1)} tokens/s</p> : null}
            </div>
          ),
        )}
      </div>
      <form
        className="aurora-border m-4 mt-2 flex items-end gap-2 rounded-2xl bg-night/70 p-2 ring-1 ring-white/10"
        data-busy={busy}
        onSubmit={(e) => {
          e.preventDefault()
          send()
        }}
      >
        <textarea
          value={input}
          rows={1}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              send()
            }
          }}
          placeholder={busy ? 'Thinking…' : 'Ask anything about your notes'}
          className="scroll-thin max-h-32 flex-1 resize-none bg-transparent px-2 py-1.5 text-[15px] outline-none placeholder:text-muted/60"
          aria-label="Question"
        />
        {busy ? (
          <button type="button" onClick={interrupt} aria-label="Stop" className="grid h-9 w-9 place-items-center rounded-xl bg-white/10 transition hover:bg-rose/30">
            <Square size={14} fill="currentColor" />
          </button>
        ) : (
          <button type="submit" disabled={!input.trim()} aria-label="Send" className="grid h-9 w-9 place-items-center rounded-xl bg-starlight text-night transition hover:bg-ion disabled:opacity-40">
            <ArrowUp size={16} />
          </button>
        )}
      </form>
      {last?.pending && llmStatus === 'loading' && <span className="sr-only">Loading model</span>}
    </Panel>
  )
}
