import type { CursorEvent, ZoomSegment } from "../model/types"
import { uid } from "../model/defaults"

export const ZOOM_TRANSITION = 0.85
/** Two or more clicks this close together (seconds) trigger a zoom. */
export const BURST_WINDOW = 3
/** Bump when the auto-zoom rules change so saved projects regenerate. */
export const AUTO_ZOOM_RULES = 2
const PRE_ROLL = 0.6
/** Hold after the last activity before zooming back out. */
const POST_ROLL = 1.2
/** Pointer activity keeps the zoom alive if it continues within this gap. */
const IDLE_GAP = 1.5
/** ...and stays within this distance (normalized) of the last click. */
const AREA_RADIUS = 0.35
/** Never extend more than this long after the last click. */
const MAX_TAIL = 8

/**
 * Build zoom segments from click activity.
 *
 * - A single isolated click does not zoom (avoids dizzying in/out pumping).
 * - Two or more clicks within BURST_WINDOW seconds start a zoom, and further
 *   clicks within the window keep it going.
 * - After the last click the zoom holds while the pointer keeps moving in the
 *   same area, then eases out. The camera follows the cursor meanwhile (see
 *   computeCamera / CAMERA_SPRING).
 */
export function autoZoom(
  events: CursorEvent[],
  duration: number,
  depth: number,
): ZoomSegment[] {
  const sorted = [...events].sort((a, b) => a.t - b.t)
  const clicks = sorted.filter((e) => e.type === "down")
  const moves = sorted.filter((e) => e.type === "move" || e.type === "up")

  // Chain clicks that land within the burst window *and* in the same area;
  // a click elsewhere starts a new burst (the camera re-targets there).
  const bursts: CursorEvent[][] = []
  for (const c of clicks) {
    const last = bursts[bursts.length - 1]
    const prev = last?.[last.length - 1]
    if (
      prev &&
      c.t - prev.t <= BURST_WINDOW &&
      Math.hypot(c.x - prev.x, c.y - prev.y) <= AREA_RADIUS
    )
      last.push(c)
    else bursts.push([c])
  }

  const groups: { start: number; end: number }[] = []
  for (const b of bursts) {
    if (b.length < 2) continue
    const lastClick = b[b.length - 1]
    let active = lastClick.t
    for (const m of moves) {
      if (m.t <= lastClick.t) continue
      if (m.t - active > IDLE_GAP || m.t - lastClick.t > MAX_TAIL) break
      if (Math.hypot(m.x - lastClick.x, m.y - lastClick.y) > AREA_RADIUS) break
      active = m.t
    }
    const start = Math.max(0, b[0].t - PRE_ROLL)
    const end = Math.min(duration, active + POST_ROLL)
    const prev = groups[groups.length - 1]
    // Bursts that would overlap become one continuous zoom.
    if (prev && start <= prev.end) prev.end = Math.max(prev.end, end)
    else groups.push({ start, end })
  }

  return groups
    .filter((g) => g.end - g.start > 0.3)
    .map((g) => ({
      id: uid(),
      start: round(g.start),
      end: round(g.end),
      depth,
      target: "auto" as const,
      track: 0,
      auto: true,
    }))
}

const round = (n: number) => Math.round(n * 1000) / 1000

/**
 * Quintic smootherstep (6x⁵ − 15x⁴ + 10x³): C2-continuous, so velocity *and*
 * acceleration are zero at both ends — no jolt when a zoom starts or settles.
 */
export const smootherstep = (x: number) => {
  const t = Math.min(1, Math.max(0, x))
  return t * t * t * (t * (t * 6 - 15) + 10)
}
/** Kept for callers that ease other UI. */
export const easeInOut = smootherstep

/**
 * Zoom easing: f(t) = 1 − (1 − t²)^3.5.
 * - f'(0) = 0: departs from rest (C1), but accelerates promptly (f''(0) = 7).
 * - Peak velocity ≈ 1.81 at t ≈ 0.41 — earlier and lower than smootherstep's
 *   1.875 at 0.5, so there is no "slow, then lurch" in the middle.
 * - Near t = 1 it behaves like 1 − (2(1 − t))^3.5: velocity and acceleration
 *   both reach 0, giving a long, soft landing (an exponential-style ease-out).
 */
export const zoomEase = (x: number) => {
  const t = Math.min(1, Math.max(0, x))
  return 1 - Math.pow(1 - t * t, 3.5)
}
export const clamp = (v: number, a: number, b: number) =>
  Math.min(b, Math.max(a, v))

/** 0..1 zoom amount contributed by one segment at time t. */
export function segmentRamp(
  seg: { start: number; end: number },
  t: number,
): number {
  if (t < seg.start || t > seg.end) return 0
  const T = Math.min(ZOOM_TRANSITION, (seg.end - seg.start) / 2)
  if (T <= 0) return 1
  // Zoom-in eases from rest and lands softly at full depth; zoom-out is the
  // same curve run toward 0, so it also lands softly back at full frame.
  const zin = zoomEase((t - seg.start) / T)
  const zout = 1 - zoomEase((t - (seg.end - T)) / T)
  return Math.min(zin, zout)
}

export interface ZoomState {
  /** Scale factor, 1 = no zoom. */
  scale: number
  /** 0..1 blend between "frame center" and the focus point. */
  amount: number
  segment: ZoomSegment | null
}

/**
 * Zoom at time t. Overlapping/adjacent segments are handled by taking the
 * strongest one, so back-to-back segments stay zoomed instead of dipping.
 */
export function zoomAt(
  segments: ZoomSegment[],
  t: number,
  apply = true,
): ZoomState {
  if (!apply) return { scale: 1, amount: 0, segment: null }
  let best: ZoomSegment | null = null
  let bestAmt = 0
  for (const s of segments) {
    let amt = segmentRamp(s, t)
    // Keep zoom held across touching segments.
    if (amt > 0 && amt < 1) {
      for (const o of segments) {
        if (o === s) continue
        if (Math.abs(o.end - s.start) < 0.05 && t - s.start < ZOOM_TRANSITION)
          amt = Math.max(amt, 1)
        if (Math.abs(o.start - s.end) < 0.05 && s.end - t < ZOOM_TRANSITION)
          amt = Math.max(amt, 1)
      }
    }
    if (amt > bestAmt) {
      bestAmt = amt
      best = s
    }
  }
  if (!best) return { scale: 1, amount: 0, segment: null }
  return {
    scale: 1 + (best.depth - 1) * bestAmt,
    amount: bestAmt,
    segment: best,
  }
}
