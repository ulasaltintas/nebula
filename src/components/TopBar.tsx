import { Brain, Cpu, MessageCircle, Plus, Sparkles, Zap } from 'lucide-react'
import { motion } from 'motion/react'
import { useNebula } from '../store/nebula'
import { loadLLM } from '../lib/ai'
import SettingsMenu from './SettingsMenu'

export default function TopBar({ count }: { count: number }) {
  const { panel, setPanel } = useNebula()
  return (
    <header className="pointer-events-none absolute inset-x-0 top-0 z-40 flex items-start justify-between gap-2 p-3 sm:gap-4 sm:p-5">
      <div className="pointer-events-auto flex items-center gap-3">
        <div
          className="h-9 w-9 rounded-full"
          style={{ background: 'radial-gradient(circle at 40% 40%, #fff 0%, #7FE3F0 22%, #6B5BD6 55%, transparent 72%)' }}
          aria-hidden
        />
        <div className="leading-tight">
          <h1 className="font-display text-xl font-bold tracking-tight">Nebula</h1>
          <p className="whitespace-nowrap text-xs text-muted">{count} {count === 1 ? 'note' : 'notes'}<span className="hidden sm:inline"> in orbit</span></p>
        </div>
      </div>

      <div className="pointer-events-auto flex items-center gap-1.5 sm:gap-2">
        <ModelPill />
        <button
          onClick={() => setPanel(panel === 'chat' ? null : 'chat')}
          className={`glass flex h-10 items-center gap-2 rounded-full px-3 text-sm font-semibold transition hover:text-ion sm:px-4 ${panel === 'chat' ? 'text-ion' : ''}`}
          aria-label="Ask your notes"
        >
          <MessageCircle size={16} /> <span className="hidden sm:inline">Ask your notes</span>
        </button>
        <button
          onClick={() => setPanel(panel === 'new' ? null : 'new')}
          className="flex h-10 items-center gap-2 rounded-full bg-starlight px-3 text-sm font-semibold text-night transition hover:bg-ion sm:px-4"
          aria-label="New note"
        >
          <Plus size={16} /> <span className="hidden sm:inline">New note</span>
        </button>
        <SettingsMenu />
      </div>
    </header>
  )
}

function ModelPill() {
  const { llmStatus, llmProgress, llmLabel, llmDevice, llmError, llmChoice } = useNebula()
  if (llmChoice === 'claude') return <ClaudePill />
  if (llmStatus === 'idle')
    return (
      <button onClick={loadLLM} className="glass group flex h-10 items-center gap-2 rounded-full px-3 text-sm font-semibold transition hover:text-ion sm:px-4" title="Downloads a small language model once (about 570 MB) and caches it in your browser.">
        <Sparkles size={16} className="text-rose transition group-hover:rotate-12" />
        <span className="hidden whitespace-nowrap md:inline">Wake the local model</span>
        <span className="sr-only md:hidden">Load the local AI model</span>
      </button>
    )
  if (llmStatus === 'loading' || llmStatus === 'warming')
    return (
      <div className="glass flex h-10 items-center gap-3 whitespace-nowrap rounded-full px-3 text-sm sm:px-4" role="status">
        <span className="text-muted">
          <span className="hidden sm:inline">{llmStatus === 'warming' ? 'Warming up GPU…' : 'Downloading model '}</span>
          {llmStatus === 'warming' ? '' : `${Math.round(llmProgress)}%`}
        </span>
        <div className="h-1 w-20 overflow-hidden rounded-full bg-white/10">
          <motion.div className="h-full bg-gradient-to-r from-ion to-rose" animate={{ width: llmStatus === 'warming' ? '100%' : `${llmProgress}%` }} />
        </div>
      </div>
    )
  if (llmStatus === 'error')
    return (
      <button onClick={loadLLM} className="glass flex h-10 items-center gap-2 rounded-full px-4 text-sm text-rose" title={llmError ?? ''}>
        Model failed to load. Retry
      </button>
    )
  return (
    <div className="glass flex h-10 items-center gap-2 rounded-full px-3 text-sm sm:px-4" title="Runs entirely on this device">
      <span className="relative flex h-2 w-2">
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-300 opacity-60" />
        <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-300" />
      </span>
      {llmDevice === 'webgpu' ? <Zap size={14} className="text-ion" /> : <Cpu size={14} className="text-muted" />}
      <span className="hidden font-medium md:inline">{llmLabel}</span>
    </div>
  )
}

function ClaudePill() {
  const { llmStatus, llmLabel, llmError } = useNebula()
  if (llmStatus === 'error')
    return (
      <button onClick={loadLLM} className="glass flex h-10 items-center gap-2 whitespace-nowrap rounded-full px-4 text-sm text-rose" title={llmError ?? ''}>
        <Brain size={15} />
        <span className="hidden md:inline">Claude needs a key. Check again</span>
        <span className="sr-only md:hidden">Claude is not set up. Check again</span>
      </button>
    )
  return (
    <div className="glass flex h-10 items-center gap-2 rounded-full px-3 text-sm sm:px-4" title="Big brain mode: answers come from Claude. The notes that match your question are sent to Anthropic." role="status">
      <span className={`inline-flex h-2 w-2 rounded-full ${llmStatus === 'ready' ? 'bg-rose' : 'animate-pulse bg-muted'}`} />
      <Brain size={14} className="text-rose" />
      <span className="hidden whitespace-nowrap font-medium md:inline">{llmStatus === 'ready' ? llmLabel : 'Checking Claude…'}</span>
    </div>
  )
}
