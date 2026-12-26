/**
 * Per-project person masks for the webcam, produced by the segmentation worker
 * (see camera/segment.ts) and sampled by the compositor.
 */
export interface MaskSet {
  fps: number
  canvases: (OffscreenCanvas | HTMLCanvasElement)[]
}

const store = new Map<string, MaskSet>()
const listeners = new Set<() => void>()

export const setMasks = (id: string, m: MaskSet | null) => {
  if (m) store.set(id, m)
  else store.delete(id)
  listeners.forEach((l) => l())
}
export const hasMasks = (id: string) => store.has(id)
export const subscribeMasks = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

let scratch: HTMLCanvasElement | OffscreenCanvas | null = null

/** Mask at time t, cross-faded between the two nearest analysed frames. */
export function maskAt(id: string, t: number) {
  const m = store.get(id)
  if (!m || m.canvases.length === 0) return null
  const f = Math.max(0, Math.min(m.canvases.length - 1, t * m.fps))
  const i = Math.floor(f)
  const k = f - i
  const a = m.canvases[i]
  const b = m.canvases[Math.min(m.canvases.length - 1, i + 1)]
  if (k < 0.05 || a === b) return a
  if (k > 0.95) return b
  if (!scratch || scratch.width !== a.width || scratch.height !== a.height) {
    scratch = typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(a.width, a.height) : Object.assign(document.createElement("canvas"), { width: a.width, height: a.height })
  }
  const g = scratch.getContext("2d") as CanvasRenderingContext2D
  g.globalCompositeOperation = "copy"
  g.globalAlpha = 1 - k
  g.drawImage(a, 0, 0)
  g.globalCompositeOperation = "lighter"
  g.globalAlpha = k
  g.drawImage(b, 0, 0)
  g.globalAlpha = 1
  g.globalCompositeOperation = "source-over"
  return scratch
}
