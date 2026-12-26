/** Messages exchanged between the popup, service worker, offscreen recorder and content script. */

export interface RecOptions {
  mic: boolean
  cam: boolean
  /** What to capture: the current tab, or a whole display chosen in Chrome's picker. */
  target?: "tab" | "screen"
}

export interface DisplayBounds {
  left: number
  top: number
  width: number
  height: number
}

export interface RecState {
  tabId: number
  startedAt: number
  phase: "starting" | "recording" | "saving"
  mode?: "tab" | "screen"
  /** Screen mode: the display being captured, used to map pointer positions. */
  display?: DisplayBounds
}

export interface RawEvent {
  /** Epoch milliseconds (performance.timeOrigin + performance.now()). */
  e: number
  x: number
  y: number
  type: "move" | "down" | "up" | "key"
  key?: string
  /** Desktop (screen) coordinates in CSS px, used for full-screen recordings. */
  sx?: number
  sy?: number
}

export type Msg = {
  type: "start"
  tabId: number
  streamId: string
  options: RecOptions
} | { type: "start-screen"; tabId: number; options: RecOptions } | {
  type: "start-screen-picked"
  tabId: number
  streamId: string
  audio: boolean
  options: RecOptions
  display: DisplayBounds
} | {
  type: "stop"
} | { type: "status" } | { type: "cf-hello" } | {
  type: "cf-events"
  events: RawEvent[]
  vw: number
  vh: number
} | { type: "cf-recording"; on: boolean } | {
  type: "recording-started"
  startedAt: number
  warnings: string[]
  video?: { width: number; height: number; label: string }
} | { type: "recording-done"; id: string; events?: number; clicks?: number } | {
  type: "recording-error"
  message: string
}

export type OffscreenMsg = {
  target: "offscreen"
  type: "start"
  streamId: string
  options: RecOptions
  tabId: number
  mode: "tab" | "screen"
  /** Screen mode: whether the user ticked "Share system audio". */
  audio: boolean
  title?: string
  url?: string
} | { target: "offscreen"; type: "stop" } | {
  target: "offscreen"
  type: "events"
  events: RawEvent[]
  vw: number
  vh: number
}

export const RESTRICTED =
  /^(chrome|edge|brave|about|chrome-extension|devtools|view-source):|^https:\/\/chrome\.google\.com\/webstore|^https:\/\/chromewebstore\.google\.com/
