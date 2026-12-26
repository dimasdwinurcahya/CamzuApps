import type { CursorEvent } from "../model/types"

export const PATH_HZ = 120

export interface CursorPath {
  hz: number
  xs: Float32Array
  ys: Float32Array
  /** Horizontal velocity (normalized units / s) for sway. */
  vx: Float32Array
  clicks: CursorEvent[]
  downs: { start: number; end: number }[]
  /** Full press-and-hold intervals (uncapped), used for the grabbing-hand cursor. */
  holds: { start: number; end: number }[]
  keys: CursorEvent[]
}

/**
 * Precompute a cursor trajectory sampled at PATH_HZ. Raw positions are
 * linearly interpolated between events, then optionally passed through a
 * critically-damped spring for smooth, natural-looking motion.
 */
export function buildCursorPath(
  events: CursorEvent[],
  duration: number,
  spring: { stiffness: number; damping: number } | null,
  /** Camera only: ignore movement within this radius (normalized) of the focus. */
  deadZone = 0,
): CursorPath {
  const n = Math.max(2, Math.ceil(duration * PATH_HZ) + 1)
  const xs = new Float32Array(n)
  const ys = new Float32Array(n)
  const vx = new Float32Array(n)
  const pos = events.filter((e) => e.type !== "key").sort((a, b) => a.t - b.t)
  if (pos.length === 0) {
    xs.fill(0.5)
    ys.fill(0.5)
  } else {
    let j = 0
    for (let i = 0; i < n; i++) {
      const t = i / PATH_HZ
      while (j < pos.length - 1 && pos[j + 1].t <= t) j++
      const a = pos[j]
      const b = pos[Math.min(j + 1, pos.length - 1)]
      if (t <= a.t || a === b) {
        xs[i] = a.x
        ys[i] = a.y
      } else {
        const k = Math.min(1, (t - a.t) / Math.max(1e-6, b.t - a.t))
        xs[i] = a.x + (b.x - a.x) * k
        ys[i] = a.y + (b.y - a.y) * k
      }
    }
  }
  if (deadZone > 0) {
    // Radial (Euclidean) hysteresis: the focus holds still while the pointer
    // stays within `deadZone` of it, then is dragged along the pointer's
    // direction so it trails exactly `deadZone` behind. Being radial, diagonal
    // motion moves the focus along a straight line instead of axis by axis.
    let ax = xs[0]
    let ay = ys[0]
    for (let i = 0; i < n; i++) {
      const dx = xs[i] - ax
      const dy = ys[i] - ay
      const dist = Math.hypot(dx, dy)
      if (dist > deadZone) {
        ax += (dx / dist) * (dist - deadZone)
        ay += (dy / dist) * (dist - deadZone)
      }
      xs[i] = ax
      ys[i] = ay
    }
  }
  if (spring) {
    const dt = 1 / PATH_HZ
    let x = xs[0]
    let y = ys[0]
    let vX = 0
    let vY = 0
    for (let i = 0; i < n; i++) {
      const ax = spring.stiffness * (xs[i] - x) - spring.damping * vX
      const ay = spring.stiffness * (ys[i] - y) - spring.damping * vY
      vX += ax * dt
      vY += ay * dt
      x += vX * dt
      y += vY * dt
      xs[i] = x
      ys[i] = y
      vx[i] = vX
    }
  } else {
    for (let i = 1; i < n; i++) vx[i] = (xs[i] - xs[i - 1]) * PATH_HZ
  }
  const clicks = events.filter((e) => e.type === "down")
  const downs: { start: number; end: number }[] = []
  const holds: { start: number; end: number }[] = []
  for (const c of clicks) {
    const up = events.find((e) => e.type === "up" && e.t >= c.t)
    if (up && up.t - c.t > 0.25) holds.push({ start: c.t, end: up.t })
    downs.push({ start: c.t, end: up ? Math.min(up.t, c.t + 0.6) : c.t + 0.15 })
  }
  return {
    hz: PATH_HZ,
    xs,
    ys,
    vx,
    clicks,
    downs,
    holds,
    keys: events.filter((e) => e.type === "key"),
  }
}

export function sampleCursor(path: CursorPath, t: number) {
  const f = Math.max(0, Math.min(path.xs.length - 1, t * path.hz))
  const i = Math.floor(f)
  const k = f - i
  const i2 = Math.min(path.xs.length - 1, i + 1)
  return {
    x: path.xs[i] + (path.xs[i2] - path.xs[i]) * k,
    y: path.ys[i] + (path.ys[i2] - path.ys[i]) * k,
    vx: path.vx[i],
  }
}

export const CURSOR_SPRING = { stiffness: 170, damping: 24 }
/**
 * Critically damped spring for the zoom camera (damping = 2·sqrt(stiffness)):
 * follows the cursor smoothly with no overshoot or wobble.
 */
export const CAMERA_SPRING = { stiffness: 16, damping: 2 * Math.sqrt(16) }

/** Camera focus deadzone: ignore pointer jitter within 6% of the frame. */
export const CAMERA_DEADZONE = 0.06
/**
 * Time constant (s) of the zero-phase low-pass filter on the focus path. Kept
 * tiny: it only rounds off the corners where the deadzone engages; a large
 * value makes the backward pass lead the cursor (floaty pre-ringing).
 */
export const CAMERA_TAU = 0.08

/**
 * Forward-backward exponential moving average (zero-phase low-pass). The
 * backward pass cancels the forward pass's lag, so the result "anticipates"
 * where the pointer is heading instead of trailing behind it.
 */
export function filtfilt(xs: Float32Array, hz: number, tau: number) {
  if (xs.length < 2 || tau <= 0) return xs
  const a = 1 - Math.exp(-1 / (hz * tau))
  for (let i = 1; i < xs.length; i++) xs[i] = xs[i - 1] + a * (xs[i] - xs[i - 1])
  for (let i = xs.length - 2; i >= 0; i--) xs[i] = xs[i + 1] + a * (xs[i] - xs[i + 1])
  return xs
}

/**
 * Focus path for the zoom camera: raw pointer → radial deadzone (micro-
 * movements don't move the camera) → critically-damped spring (responsive,
 * no overshoot) → very light zero-phase low-pass to soften deadzone corners.
 */
export function buildCameraPath(events: CursorEvent[], duration: number): CursorPath {
  const p = buildCursorPath(events, duration, CAMERA_SPRING, CAMERA_DEADZONE)
  filtfilt(p.xs, p.hz, CAMERA_TAU)
  filtfilt(p.ys, p.hz, CAMERA_TAU)
  for (let i = 1; i < p.vx.length; i++) p.vx[i] = (p.xs[i] - p.xs[i - 1]) * p.hz
  return p
}
