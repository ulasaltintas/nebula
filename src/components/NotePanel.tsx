import { useEffect, useMemo, useState } from 'react'
import Markdown from 'react-markdown'
import { Pencil, Trash2, MessageCircle, Check, Orbit } from 'lucide-react'
import Panel from './Panel'
import type { Note } from '../lib/db'
import type { Galaxy } from '../lib/layout'
import { useNebula } from '../store/nebula'
import { related, updateNote, deleteNote } from '../lib/notes'

export default function NotePanel({ notes, galaxy }: { notes: Note[]; galaxy: Galaxy }) {
  const selectedId = useNebula((s) => s.selectedId)
  const select = useNebula((s) => s.select)
  const note = notes.find((n) => n.id === selectedId)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState({ title: '', body: '' })
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    setEditing(false)
    if (note) setDraft({ title: note.title, body: note.body })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId])

  const rel = useMemo(() => (note ? related(note, notes, 6) : []), [note, notes])
  if (!note) return null
  const star = galaxy.byId.get(note.id)
  const cluster = galaxy.clusters.find((c) => c.index === star?.cluster)
  const colorOf = (id: string) => galaxy.clusters.find((c) => c.index === galaxy.byId.get(id)?.cluster)?.color ?? '#fff'

  const save = async () => {
    setSaving(true)
    await updateNote(note.id, draft)
    setSaving(false)
    setEditing(false)
    useNebula.setState((s) => ({ flyTick: s.flyTick + 1 }))
  }

  return (
    <Panel
      accent={cluster?.color}
      title={
        <>
          {cluster && (
            <button
              onClick={() => useNebula.setState({ activeCluster: cluster.index })}
              className="mb-2 inline-flex items-center gap-2 text-xs font-semibold transition hover:opacity-80"
              style={{ color: cluster.color }}
            >
              <span className="h-2 w-2 rounded-full" style={{ background: cluster.color, boxShadow: `0 0 10px ${cluster.color}` }} />
              {cluster.label}
            </button>
          )}
          {editing ? (
            <input
              value={draft.title}
              onChange={(e) => setDraft({ ...draft, title: e.target.value })}
              className="w-full rounded-lg bg-white/5 px-2 py-1 font-display text-2xl font-bold outline-none ring-1 ring-white/10 focus:ring-ion/60"
              aria-label="Title"
            />
          ) : (
            <h2 className="font-display text-2xl font-bold leading-tight text-balance">{note.title}</h2>
          )}
          <p className="mt-1 text-xs text-muted">
            Edited {new Date(note.updatedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}
            {note.source && note.source !== 'demo' ? `, imported from ${note.source}` : ''}
          </p>
        </>
      }
    >
      <div className="scroll-thin flex-1 overflow-y-auto px-6 pb-6">
        {editing ? (
          <textarea
            value={draft.body}
            onChange={(e) => setDraft({ ...draft, body: e.target.value })}
            className="scroll-thin mt-2 h-64 w-full resize-none rounded-xl bg-white/5 p-3 text-[15px] leading-relaxed outline-none ring-1 ring-white/10 focus:ring-ion/60"
            aria-label="Note body"
          />
        ) : (
          <div className="prose-nebula mt-2 text-[15px] text-starlight/90">
            <Markdown>{note.body}</Markdown>
          </div>
        )}

        <div className="mt-4 flex flex-wrap gap-2">
          {editing ? (
            <button onClick={save} disabled={saving} className="flex items-center gap-2 rounded-full bg-starlight px-4 py-2 text-sm font-semibold text-night transition hover:bg-ion disabled:opacity-60">
              <Check size={15} /> {saving ? 'Re-embedding…' : 'Save note'}
            </button>
          ) : (
            <button onClick={() => setEditing(true)} className="flex items-center gap-2 rounded-full bg-white/8 px-4 py-2 text-sm font-semibold transition hover:bg-white/15">
              <Pencil size={14} /> Edit
            </button>
          )}
          <button
            onClick={() => useNebula.setState({ panel: 'chat', chatDraft: `How does "${note.title}" connect to my other notes?` })}
            className="flex items-center gap-2 rounded-full bg-white/8 px-4 py-2 text-sm font-semibold transition hover:bg-white/15"
          >
            <MessageCircle size={14} /> Ask about this
          </button>
          <button
            onClick={() => useNebula.setState({ panel: 'wormhole', selectedId: null, wormhole: { from: note.id, to: null, ids: [], sims: [], step: null }, highlights: {} })}
            className="flex items-center gap-2 rounded-full bg-white/8 px-4 py-2 text-sm font-semibold transition hover:bg-white/15"
            title="Find the chain of ideas that leads from this note to another"
          >
            <Orbit size={14} className="text-haze" /> Wormhole
          </button>
          <button
            onClick={async () => {
              if (!confirm(`Delete "${note.title}"?`)) return
              await deleteNote(note.id)
              select(null)
            }}
            className="ml-auto flex items-center gap-2 rounded-full px-3 py-2 text-sm text-muted transition hover:bg-rose/10 hover:text-rose"
            aria-label="Delete note"
          >
            <Trash2 size={14} />
          </button>
        </div>

        {rel.length > 0 && <h3 className="mb-3 mt-8 font-display text-sm font-bold text-muted">Nearest stars</h3>}
        <ul className="space-y-1">
          {rel.map(({ note: r, score }) => (
            <li key={r.id}>
              <button
                onClick={() => select(r.id)}
                onMouseEnter={() => useNebula.setState({ hoverId: r.id })}
                onMouseLeave={() => useNebula.setState({ hoverId: null })}
                className="group flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left transition hover:bg-white/6"
              >
                <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: colorOf(r.id), boxShadow: `0 0 8px ${colorOf(r.id)}` }} />
                <span className="min-w-0 flex-1 truncate text-sm group-hover:text-ion">{r.title}</span>
                <span className="h-1 w-14 shrink-0 overflow-hidden rounded-full bg-white/10" title={`${Math.round(score * 100)}% similar`}>
                  <span className="block h-full rounded-full bg-gradient-to-r from-haze to-ion" style={{ width: `${Math.max(6, Math.min(100, (score / (rel[0]?.score || 1)) * 100))}%` }} />
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </Panel>
  )
}
