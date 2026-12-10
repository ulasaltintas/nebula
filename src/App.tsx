import { useEffect, useMemo, useState, lazy, Suspense } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { AnimatePresence } from 'motion/react'
import { db } from './lib/db'
import { buildGalaxy } from './lib/layout'
import { seedIfEmpty, importFiles, getTopicVecs } from './lib/notes'
import type { TopicVec } from './lib/layout'
import { useNebula } from './store/nebula'
import TopBar from './components/TopBar'
import CommandBar from './components/CommandBar'
import Legend from './components/Legend'
import NotePanel from './components/NotePanel'
import ChatPanel from './components/ChatPanel'
import NewNotePanel from './components/NewNotePanel'
import WormholePanel from './components/WormholePanel'
import TimeLapse from './components/TimeLapse'
import QuizPanel from './components/QuizPanel'
import DarkMatterPanel from './components/DarkMatterPanel'
import { mastery } from './lib/quiz'
import Boot from './components/Boot'

const Galaxy = lazy(() => import('./components/Galaxy'))

export default function App() {
  const notes = useLiveQuery(() => db.notes.toArray(), [])
  const names = useLiveQuery(async () => ((await db.meta.get('clusterNames'))?.value ?? {}) as Record<string, string>, [])
  const reviews = useLiveQuery(() => db.reviews.toArray(), [])
  const panel = useNebula((s) => s.panel)
  const importStatus = useNebula((s) => s.importStatus)
  const [booting, setBooting] = useState(true)
  const [bootError, setBootError] = useState<string | null>(null)
  const [dragging, setDragging] = useState(false)

  const [topics, setTopics] = useState<TopicVec[]>([])

  useEffect(() => {
    seedIfEmpty()
      .then(getTopicVecs)
      .then(setTopics)
      .catch((e) => setBootError(String(e?.message ?? e)))
      .finally(() => setBooting(false))
  }, [])

  // quiz progress makes well-known stars glow
  useEffect(() => {
    useNebula.setState({ mastery: Object.fromEntries((reviews ?? []).map((r) => [r.noteId, mastery(r)])) })
  }, [reviews])

  // leaving the wormhole panel (e.g. opening a note from the path) closes the wormhole
  useEffect(() => {
    if (panel !== 'wormhole' && useNebula.getState().wormhole) useNebula.setState({ wormhole: null, highlights: {} })
  }, [panel])

  const galaxy = useMemo(() => buildGalaxy(notes ?? [], names ?? {}, topics), [notes, names, topics])
  if (import.meta.env.DEV) (window as any).__galaxy = galaxy

  // drag & drop markdown / text files anywhere
  useEffect(() => {
    const over = (e: DragEvent) => {
      if (e.dataTransfer?.types.includes('Files')) {
        e.preventDefault()
        setDragging(true)
      }
    }
    const leave = (e: DragEvent) => {
      if (!e.relatedTarget) setDragging(false)
    }
    const drop = async (e: DragEvent) => {
      e.preventDefault()
      setDragging(false)
      const files = [...(e.dataTransfer?.files ?? [])]
      const added = await importFiles(files)
      if (added.length) useNebula.getState().select(added[0].id)
    }
    window.addEventListener('dragover', over)
    window.addEventListener('dragleave', leave)
    window.addEventListener('drop', drop)
    return () => {
      window.removeEventListener('dragover', over)
      window.removeEventListener('dragleave', leave)
      window.removeEventListener('drop', drop)
    }
  }, [])

  const ready = notes && notes.length > 0

  return (
    <div className="relative h-full w-full">
      <div className="absolute inset-0">
        {ready && (
          <Suspense fallback={null}>
            <Galaxy galaxy={galaxy} notes={notes} />
          </Suspense>
        )}
      </div>

      <TopBar count={notes?.length ?? 0} />
      {ready && <Legend galaxy={galaxy} notes={notes} />}
      {ready && <CommandBar notes={notes} />}
      {ready && <TimeLapse notes={notes} galaxy={galaxy} />}

      <AnimatePresence mode="wait">
        {panel === 'note' && ready && <NotePanel key="note" notes={notes} galaxy={galaxy} />}
        {panel === 'chat' && ready && <ChatPanel key="chat" notes={notes} />}
        {panel === 'new' && <NewNotePanel key="new" />}
        {panel === 'wormhole' && ready && <WormholePanel key="wormhole" notes={notes} galaxy={galaxy} />}
        {panel === 'quiz' && ready && <QuizPanel key="quiz" notes={notes} galaxy={galaxy} />}
        {panel === 'darkmatter' && ready && <DarkMatterPanel key="darkmatter" notes={notes} galaxy={galaxy} />}
      </AnimatePresence>

      <AnimatePresence>{(booting || !notes || (!ready && !bootError)) && <Boot key="boot" error={bootError} empty={!booting && notes?.length === 0} />}</AnimatePresence>

      {importStatus && (
        <div role="status" className="glass absolute bottom-24 left-1/2 z-40 -translate-x-1/2 rounded-full px-5 py-2.5 text-sm text-starlight/90">
          {importStatus}
        </div>
      )}
      {dragging && (
        <div className="pointer-events-none absolute inset-4 z-50 grid place-items-center rounded-3xl border-2 border-dashed border-ion/60 bg-night/40 backdrop-blur-sm">
          <p className="font-display text-2xl text-ion">Drop notes or PDFs to add them as stars</p>
        </div>
      )}
    </div>
  )
}
