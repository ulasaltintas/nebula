import { create } from 'zustand'

export type LLMStatus = 'idle' | 'loading' | 'warming' | 'ready' | 'error'
export type Panel = 'chat' | 'note' | 'new' | 'wormhole' | 'quiz' | 'darkmatter' | null
export type Wormhole = { from: string; to: string | null; ids: string[]; sims: number[]; step: number | null }
export type ModelChoice = 'fast' | 'smart' | 'claude'

type State = {
  llmStatus: LLMStatus
  llmProgress: number
  llmLabel: string
  llmDevice: string
  llmError: string | null
  llmNote: string | null
  llmChoice: ModelChoice
  embedProgress: number
  embedReady: boolean

  selectedId: string | null
  hoverId: string | null
  /** note id -> relevance 0..1, for search / chat citations */
  highlights: Record<string, number>
  panel: Panel
  activeCluster: number | null
  /** bumps whenever the camera should fly to selectedId */
  flyTick: number
  /** text to prefill (and auto-send) in chat */
  chatDraft: string | null
  /** an open wormhole: the path between two notes, and which hop the camera is on */
  wormhole: Wormhole | null
  /** time-lapse: how many stars (in creation order) are visible; null when not playing */
  reveal: number | null
  /** speech model download, 0-100; null until a voice note is first transcribed */
  asrProgress: number | null
  /** note id -> 0..1, how well the quiz says you know it (known stars glow brighter) */
  mastery: Record<string, number>
  /** prefill for the new-note panel (e.g. a dark matter suggestion) */
  newDraft: { title: string; body: string } | null
  /** gaps between constellations to draw as dark matter; the hovered one is brighter */
  darkSpots: { pos: [number, number, number]; active: boolean }[]
  /** a point the camera should fly to (bump focusTick to re-trigger) */
  focusPoint: [number, number, number] | null
  focusTick: number
  /** progress or problem while importing files */
  importStatus: string | null

  select: (id: string | null, fly?: boolean) => void
  setPanel: (p: Panel) => void
}

export const useNebula = create<State>((set) => ({
  llmStatus: 'idle',
  llmProgress: 0,
  llmLabel: '',
  llmDevice: '',
  llmError: null,
  llmNote: null,
  llmChoice: (localStorage.getItem('nebula.model') as ModelChoice) || 'fast',
  embedProgress: 0,
  embedReady: false,

  selectedId: null,
  hoverId: null,
  highlights: {},
  panel: null,
  activeCluster: null,
  flyTick: 0,
  chatDraft: null,
  wormhole: null,
  reveal: null,
  asrProgress: null,
  mastery: {},
  newDraft: null,
  darkSpots: [],
  focusPoint: null,
  focusTick: 0,
  importStatus: null,

  select: (id, fly = true) =>
    set((s) => ({
      selectedId: id,
      panel: id ? 'note' : s.panel === 'note' ? null : s.panel,
      flyTick: fly && id ? s.flyTick + 1 : s.flyTick,
    })),
  setPanel: (panel) => set({ panel }),
}))
