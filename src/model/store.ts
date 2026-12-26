import { create } from "zustand"
import type { Project } from "./types"

export type PanelId = "style" | "export" | "zoom" | "crop" | "audio" | "camera"
  | "captions" | "raw" | "help" | "segment"

interface EditorState {
  project: Project | null
  past: Project[]
  future: Project[]
  /** When set, edits are coalesced into a single undo step (drags, sliders). */
  gestureOpen: boolean
  selected: string[]
  panel: PanelId
  zoomMode: "global" | "segment"
  pxPerSec: number

  load: (p: Project) => void
  close: () => void
  /** Apply an edit. Recorded in history unless `silent`. */
  edit: (fn: (p: Project) => Project, opts?: { silent?: boolean }) => void
  beginGesture: () => void
  endGesture: () => void
  undo: () => void
  redo: () => void
  select: (ids: string[]) => void
  setPanel: (p: PanelId) => void
  setZoomMode: (m: "global" | "segment") => void
  setPxPerSec: (n: number) => void
}

const HISTORY_LIMIT = 100

export const useEditor = create<EditorState>((set, get) => ({
  project: null,
  past: [],
  future: [],
  gestureOpen: false,
  selected: [],
  panel: "style",
  zoomMode: "global",
  pxPerSec: 40,

  load: (p) =>
    set({ project: p, past: [], future: [], selected: [], gestureOpen: false }),
  close: () => set({ project: null, past: [], future: [], selected: [] }),

  edit: (fn, opts) => {
    const { project, past, gestureOpen } = get()
    if (!project) return
    const next = { ...fn(project), updatedAt: Date.now() }
    if (opts?.silent || gestureOpen) {
      set({ project: next })
    } else {
      set({
        project: next,
        past: [...past, project].slice(-HISTORY_LIMIT),
        future: [],
      })
    }
  },
  beginGesture: () => {
    const { project, past, gestureOpen } = get()
    if (!project || gestureOpen) return
    set({
      gestureOpen: true,
      past: [...past, project].slice(-HISTORY_LIMIT),
      future: [],
    })
  },
  endGesture: () => set({ gestureOpen: false }),
  undo: () => {
    const { project, past, future } = get()
    if (!project || past.length === 0) return
    const prev = past[past.length - 1]
    set({
      project: prev,
      past: past.slice(0, -1),
      future: [project, ...future],
    })
  },
  redo: () => {
    const { project, past, future } = get()
    if (!project || future.length === 0) return
    set({
      project: future[0],
      past: [...past, project],
      future: future.slice(1),
    })
  },
  select: (ids) => set({ selected: ids }),
  setPanel: (panel) => set({ panel }),
  setZoomMode: (zoomMode) => set({ zoomMode }),
  setPxPerSec: (pxPerSec) =>
    set({ pxPerSec: Math.max(4, Math.min(400, pxPerSec)) }),
}))

/** Typed setter for nested settings, e.g. setIn('style', s => ({...s, aspect})). */
export function editSection<K extends keyof Project>(
  key: K,
  fn: (v: Project[K]) => Project[K],
  silent = false,
) {
  useEditor.getState().edit((p) => ({ ...p, [key]: fn(p[key]) }), { silent })
}
