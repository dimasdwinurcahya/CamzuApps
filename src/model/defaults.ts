import type { Project, ProjectSources } from "./types"

export const uid = () => Math.random().toString(36).slice(2, 10)

export const GRADIENTS: [string, string, number][] = [
  ["#c026d3", "#f97316", 135],
  ["#0ea5e9", "#2563eb", 160],
  ["#a5b4fc", "#e9d5ff", 135],
  ["#93c5fd", "#f9a8d4", 200],
  ["#22d3ee", "#a21caf", 120],
  ["#fdba74", "#f59e0b", 160],
  ["#d9f99d", "#fde047", 135],
  ["#818cf8", "#93c5fd", 180],
  ["#a5f3fc", "#fbcfe8", 160],
  ["#34d399", "#06b6d4", 135],
  ["#4f46e5", "#22d3ee", 120],
  ["#fb7185", "#fbbf24", 135],
]

/** Procedural "wallpapers": mesh gradients defined by blobs over a base color. */
export const WALLPAPERS: {
  base: string
  blobs: [number, number, number, string][]
}[] = [
  {
    base: "#1e1b4b",
    blobs: [
      [0.15, 0.2, 0.7, "#7c3aed"],
      [0.85, 0.3, 0.6, "#db2777"],
      [0.5, 0.95, 0.8, "#2563eb"],
    ],
  },
  {
    base: "#fef3c7",
    blobs: [
      [0.1, 0.9, 0.7, "#fb923c"],
      [0.9, 0.1, 0.6, "#f472b6"],
      [0.6, 0.6, 0.5, "#fde68a"],
    ],
  },
  {
    base: "#022c22",
    blobs: [
      [0.2, 0.3, 0.7, "#059669"],
      [0.8, 0.8, 0.7, "#0e7490"],
      [0.75, 0.15, 0.4, "#a3e635"],
    ],
  },
  {
    base: "#e0f2fe",
    blobs: [
      [0.2, 0.2, 0.6, "#93c5fd"],
      [0.85, 0.7, 0.7, "#c4b5fd"],
      [0.3, 0.9, 0.5, "#99f6e4"],
    ],
  },
  {
    base: "#0c0a09",
    blobs: [
      [0.3, 0.7, 0.8, "#ea580c"],
      [0.8, 0.2, 0.6, "#be123c"],
    ],
  },
  {
    base: "#f5f5f4",
    blobs: [
      [0.15, 0.15, 0.5, "#d6d3d1"],
      [0.85, 0.85, 0.6, "#a8a29e"],
      [0.75, 0.25, 0.35, "#fafaf9"],
    ],
  },
]

export const SWATCHES = [
  "#ffffff",
  "#f4f4f5",
  "#18181b",
  "#1e3a8a",
  "#065f46",
  "#7c2d12",
  "#fde68a",
  "#fbcfe8",
]

export const DEPTH_PRESETS = [1.25, 1.5, 2, 2.5, 3]

export function defaultSources(
  partial: Partial<ProjectSources> = {},
): ProjectSources {
  return {
    webcamOffset: 0,
    micOffset: 0,
    width: 1920,
    height: 1080,
    ...partial,
  }
}

export function createProject(init: {
  name: string
  duration: number
  sources: ProjectSources
  events?: Project["events"]
  id?: string
}): Project {
  const now = Date.now()
  return {
    version: 1,
    id: init.id ?? uid(),
    name: init.name,
    createdAt: now,
    updatedAt: now,
    duration: init.duration,
    sources: init.sources,
    events: init.events ?? [],
    trim: { start: 0, end: init.duration },
    cuts: [],
    segments: [],
    style: {
      aspect: "16:9",
      background: {
        type: "gradient",
        gradient: 0,
        image: 0,
        color: "#18181b",
        padding: 0.08,
      },
      cursor: {
        overlay: true,
        size: "medium",
        smooth: true,
        sway: false,
        shadow: true,
      },
      click: { style: "orb", force: "moderate", color: "#ffffff" },
    },
    zoom: {
      depth: 2,
      apply: true,
      autoFromClicks: true,
      tracks: 2,
      segments: [],
    },
    crop: {
      inset: { top: 0, right: 0, bottom: 0, left: 0 },
      frame: "default",
      shadow: true,
      border: false,
      radius: 0.012,
    },
    audio: { system: 1, mic: 1, clickSound: false, clickVolume: 0.5 },
    camera: {
      show: true,
      size: "medium",
      position: 8,
      edges: "rounded",
      aspect: "square",
      flip: false,
      shadow: true,
      border: false,
      delay: 0,
      restingLayout: "bubble",
      zoomedLayout: "bubble",
      crop: { x: 0, y: 0, w: 1, h: 1 },
      background: "original",
      blur: "moderate",
      segments: [],
    },
    export: {
      format: "mp4",
      resolution: "1080p",
      quality: 0.8,
      fps: 30,
      showCamera: true,
      showCaptions: true,
      gifWidth: 640,
      gifFps: 15,
    },
    captions: {
      settings: {
        show: true,
        size: "medium",
        position: "bottom",
        fill: "#ffffff",
        stroke: null,
        background: "#000000",
        activeFill: "#86efac",
        activeStroke: null,
        fallbackActive: false,
      },
      items: [],
    },
  }
}

/** Fill in fields that may be missing from older/partial project files. */
export function normalizeProject(p: Project): Project {
  const base = createProject({
    name: p.name,
    duration: p.duration,
    sources: p.sources,
    id: p.id,
  })
  return {
    ...base,
    ...p,
    style: {
      ...base.style,
      ...p.style,
      background: { ...base.style.background, ...p.style?.background },
      cursor: { ...base.style.cursor, ...p.style?.cursor },
      click: { ...base.style.click, ...p.style?.click },
    },
    zoom: { ...base.zoom, ...p.zoom },
    crop: {
      ...base.crop,
      ...p.crop,
      inset: { ...base.crop.inset, ...p.crop?.inset },
    },
    audio: { ...base.audio, ...p.audio },
    camera: { ...base.camera, ...p.camera },
    export: { ...base.export, ...p.export },
    captions: {
      ...base.captions,
      ...p.captions,
      settings: { ...base.captions.settings, ...p.captions?.settings },
      items: p.captions?.items ?? [],
    },
    sources: defaultSources(p.sources),
    trim: p.trim ?? base.trim,
    cuts: p.cuts ?? [],
    events: p.events ?? [],
    segments: p.segments ?? [],
  }
}
