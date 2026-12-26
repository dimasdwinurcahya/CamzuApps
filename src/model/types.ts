/**
 * Project format v1. Plain JSON (no class instances) so it can be stored in
 * IndexedDB, bundled in a .cursorful file, and later read by a native app.
 * All times are in seconds on the *source* timeline (the raw recording).
 * All cursor coordinates are normalized 0..1 relative to the captured viewport.
 */

export type CursorEventType = "move" | "down" | "up" | "key"

export interface CursorEvent {
  t: number
  x: number
  y: number
  type: CursorEventType
  key?: string
  /** Viewport size in CSS px when the event happened (informational). */
  vw?: number
  vh?: number
}

export interface Range {
  id: string
  start: number
  end: number
}

export type ZoomTarget = "auto" | { x: number; y: number }

export interface ZoomSegment
  extends Range {
  /** Generated from click events (regenerating replaces these only). */
  depth: number
  target: ZoomTarget
  track: number
  auto?: boolean
}

export type Aspect = "auto" | "16:9" | "9:16" | "4:3" | "1:1" | "4:5"

export type BackgroundType = "image" | "hidden" | "gradient" | "color"

export interface StyleSettings {
  aspect: Aspect
  background: {
    type: BackgroundType
    gradient: number
    image: number
    /** Blob key of a user-supplied wallpaper. */
    customImage?: string
    color: string
    padding: number
  }
  cursor: {
    overlay: boolean
    size: "small" | "medium" | "large" | "xl"
    smooth: boolean
    sway: boolean
    shadow: boolean
  }
  click: {
    style: "orb" | "ring" | "none"
    force: "subtle" | "moderate" | "strong"
    color: string
  }
}

export interface ZoomSettings {
  depth: number
  apply: boolean
  autoFromClicks: boolean
  /** Auto-zoom rule version the generated segments were built with. */
  autoRules?: number
  tracks: number
  segments: ZoomSegment[]
}

export interface CropSettings {
  inset: { top: number; right: number; bottom: number; left: number }
  frame: "default" | "minimal" | "hidden"
  shadow: boolean
  border: boolean
  radius: number
}

export interface AudioSettings {
  system: number
  mic: number
  clickSound: boolean
  clickVolume: number
  /**
   * Microphone noise reduction: "standard" = spectral gating, "ai" = RNNoise.
   * `true` is the legacy value from older projects and means "standard".
   */
  denoise?: boolean | DenoiseMode
}

export type DenoiseMode = "off" | "standard" | "ai"

/** Normalised denoise mode (handles the legacy boolean). */
export const denoiseModeOf = (a: { denoise?: boolean | DenoiseMode }): DenoiseMode =>
  a.denoise === true ? "standard" : a.denoise ? a.denoise : "off"

export interface CameraSettings {
  show: boolean
  size: "small" | "medium" | "large"
  /** 0..8, row-major in a 3x3 grid. */
  position: number
  edges: "square" | "rounded" | "circle"
  aspect: "flexible" | "square" | "landscape" | "portrait"
  flip: boolean
  /** Bubble shrinks while the screen is zoomed in, grows back on zoom out. */
  shrinkOnZoom?: boolean
  shadow: boolean
  border: boolean
  /** Seconds, positive = camera lags behind the screen. */
  delay: number
  /** Layout while the screen is not zoomed. */
  restingLayout: CameraLayout
  /** Layout while the screen is zoomed in. */
  zoomedLayout: CameraLayout
  /** Normalised crop rectangle inside the webcam frame. */
  crop: { x: number; y: number; w: number; h: number }
  /** Webcam backdrop: keep as-is, blur behind the person, or remove it. */
  background: "original" | "blur" | "remove"
  blur: "light" | "moderate" | "strong"
  /** Time ranges (source time) that override the global settings. */
  segments: CameraSegment[]
}

export type CameraOverrides = Partial<Omit<CameraSettings, "segments">>

export interface CameraSegment extends Range {
  overrides: CameraOverrides
  /** Timeline row (shared with zoom and effect segments). */
  track?: number
}

export type FxKind = "crop" | "speed" | "audio" | "text" | "blur"

interface FxBase extends Range {
  track: number
}
export interface CropFx extends FxBase {
  kind: "crop"
  inset: { top: number; right: number; bottom: number; left: number }
}
export interface SpeedFx extends FxBase {
  kind: "speed"
  /** Playback rate inside the segment, e.g. 2 = twice as fast. */
  rate: number
}
export interface AudioFx extends FxBase {
  kind: "audio"
  /** Volume multiplier for all audio inside the segment (0 = mute). */
  volume: number
}
export interface TextFx extends FxBase {
  kind: "text"
  text: string
  /** Centre of the text box, normalised to the output canvas. */
  x: number
  y: number
  /** Font size relative to the canvas' short side. */
  size: number
  color: string
  background: boolean
}
export interface BlurFx extends FxBase {
  kind: "blur"
  /** Area to blur, normalised to the (cropped) screen video. */
  rect: { x: number; y: number; w: number; h: number }
  amount: number
}
export type FxSegment = CropFx | SpeedFx | AudioFx | TextFx | BlurFx

export type CameraLayout = "bubble" | "split-right" | "split-left"

export type Resolution = "720p" | "1080p" | "1440p" | "4k"

export interface ExportSettings {
  format: "mp4" | "gif"
  resolution: Resolution
  quality: number
  fps: 30 | 60
  showCamera: boolean
  showCaptions: boolean
  gifWidth: 480 | 640 | 800
  gifFps: 10 | 15 | 20
}

export interface CaptionWord {
  text: string
  start: number
  end: number
}

export interface Caption {
  id: string
  start: number
  end: number
  text: string
  /** Word timings from speech-to-text; dropped when the text is edited by hand. */
  words?: CaptionWord[]
}

export interface CaptionSettings {
  show: boolean
  size: "small" | "medium" | "large"
  position: "bottom" | "top"
  /** Colors; `null` = none. */
  fill: string
  stroke: string | null
  background: string | null
  activeFill: string
  activeStroke: string | null
  /** Captions without word timings are drawn entirely in the active style. */
  fallbackActive: boolean
}

export interface CaptionsState {
  settings: CaptionSettings
  items: Caption[]
  /** Whisper model + language used for the last generation (informational). */
  language?: string
}

export interface ProjectSources {
  /** Blob keys in IndexedDB. `demo` renders a built-in synthetic screen. */
  screen?: string
  webcam?: string
  mic?: string
  demo?: boolean
  /** Seconds the webcam/mic recording started after the screen recording. */
  webcamOffset: number
  micOffset: number
  width: number
  height: number
  pageTitle?: string
  pageUrl?: string
}

export interface Project {
  version: 1
  id: string
  name: string
  createdAt: number
  updatedAt: number
  duration: number
  sources: ProjectSources
  events: CursorEvent[]
  trim: { start: number; end: number }
  cuts: Range[]
  style: StyleSettings
  zoom: ZoomSettings
  crop: CropSettings
  audio: AudioSettings
  camera: CameraSettings
  /** Timeline effect segments: crop, speed, audio, text and blur. */
  segments: FxSegment[]
  captions: CaptionsState
  export: ExportSettings
  /** Links created with "Share via Google Drive". */
  shares?: DriveShare[]
}

export interface DriveShare {
  fileId: string
  url: string
  name: string
  createdAt: number
  public: boolean
}

/** Feature flag hook for a future paid tier. Everything is free for now. */
export const isPro = false
