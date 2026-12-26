import { describe, expect, it } from "vitest"
import { smootherstep } from "./autoZoom"
import { buildCameraPath, filtfilt } from "./cursorPath"
import type { CursorEvent } from "../model/types"

describe("smootherstep", () => {
  it("has zero velocity and acceleration at both ends", () => {
    const h = 1e-3
    const v = (x: number) => (smootherstep(x + h) - smootherstep(x - h)) / (2 * h)
    const acc = (x: number) => (smootherstep(x + h) - 2 * smootherstep(x) + smootherstep(x - h)) / (h * h)
    expect(v(h)).toBeLessThan(1e-4)
    expect(v(1 - h)).toBeLessThan(1e-4)
    expect(Math.abs(acc(2 * h))).toBeLessThan(0.2)
    expect(Math.abs(acc(1 - 2 * h))).toBeLessThan(0.2)
    expect(smootherstep(0.5)).toBeCloseTo(0.5)
  })
})

describe("camera focus path", () => {
  it("is zero-phase (no lag) for a step", () => {
    const xs = new Float32Array(240)
    for (let i = 120; i < 240; i++) xs[i] = 1
    filtfilt(xs, 60, 0.3)
    expect(xs[120]).toBeGreaterThan(0.35)
    expect(xs[120]).toBeLessThan(0.65)
  })

  it("ignores pointer jitter inside the deadzone", () => {
    const ev: CursorEvent[] = []
    for (let i = 0; i < 300; i++)
      ev.push({ t: i / 60, x: 0.5 + (i % 2 ? 0.02 : -0.02), y: 0.5 + (i % 3 ? 0.015 : -0.015), type: "move" })
    const p = buildCameraPath(ev, 5)
    let max = 0
    for (let i = 30; i < p.xs.length - 30; i++) max = Math.max(max, Math.abs(p.xs[i] - p.xs[i - 1]))
    expect(max).toBeLessThan(1e-4)
  })

  it("still follows a real move", () => {
    const ev: CursorEvent[] = [
      { t: 0, x: 0.2, y: 0.5, type: "move" },
      { t: 1, x: 0.2, y: 0.5, type: "move" },
      { t: 1.5, x: 0.8, y: 0.5, type: "move" },
    ]
    const p = buildCameraPath(ev, 4)
    expect(p.xs[p.xs.length - 1]).toBeGreaterThan(0.7)
  })
})

import { segmentRamp, zoomEase } from "./autoZoom"
import { buildCursorPath } from "./cursorPath"
import { computeCamera, computeLayout } from "../engine/compose"
import { createProject, defaultSources } from "../model/defaults"

describe("zoomEase", () => {
  const h = 1e-4
  const v = (x: number) => (zoomEase(Math.min(1, x + h)) - zoomEase(Math.max(0, x - h))) / (Math.min(1, x + h) - Math.max(0, x - h))
  it("starts and lands at rest", () => {
    expect(zoomEase(0)).toBe(0)
    expect(zoomEase(1)).toBe(1)
    expect(v(0)).toBeLessThan(1e-3)
    expect(v(1)).toBeLessThan(1e-3)
  })
  it("peaks early and below smootherstep's mid-transition velocity", () => {
    let peak = 0
    let at = 0
    for (let x = 0.01; x < 1; x += 0.01) if (v(x) > peak) (peak = v(x)), (at = x)
    expect(peak).toBeLessThan(1.875)
    expect(at).toBeLessThan(0.5)
  })
  it("ramps a segment in and out symmetrically at the ends", () => {
    const seg = { start: 1, end: 5 }
    expect(segmentRamp(seg, 1)).toBe(0)
    expect(segmentRamp(seg, 5)).toBeCloseTo(0)
    expect(segmentRamp(seg, 3)).toBe(1)
    expect(segmentRamp(seg, 1.2)).toBeCloseTo(1 - segmentRamp(seg, 5 - 0.85 + 0.2), 6)
  })
})

describe("radial deadzone", () => {
  it("moves the focus along a straight line for diagonal motion", () => {
    const ev: CursorEvent[] = [
      { t: 0, x: 0.2, y: 0.2, type: "move" },
      { t: 1, x: 0.2, y: 0.2, type: "move" },
      { t: 2, x: 0.7, y: 0.6, type: "move" },
    ]
    const p = buildCursorPath(ev, 3, null, 0.06)
    // Every moved sample stays on the line from (0.2,0.2) toward (0.7,0.6).
    for (let i = 0; i < p.xs.length; i++) {
      const dx = p.xs[i] - 0.2
      const dy = p.ys[i] - 0.2
      expect(Math.abs(dx * 0.4 - dy * 0.5)).toBeLessThan(1e-5)
    }
    const last = p.xs.length - 1
    expect(Math.hypot(0.7 - p.xs[last], 0.6 - p.ys[last])).toBeCloseTo(0.06, 4)
  })
})

describe("computeCamera viewport", () => {
  const W = 1600
  const H = 900
  const make = (fx: number, fy: number) => {
    const p = createProject({
      name: "t",
      duration: 10,
      sources: defaultSources({ demo: true, width: 1600, height: 900 }),
    })
    p.style.background.type = "hidden"
    p.zoom.segments = [{ id: "z", start: 1, end: 6, depth: 2, target: { x: fx, y: fy }, track: 0 }]
    const layout = computeLayout(p, W, H, 1600, 900)
    const empty = { hz: 60, xs: new Float32Array(2), ys: new Float32Array(2), vx: new Float32Array(2), clicks: [], downs: [], holds: [], keys: [] }
    return (t: number) => computeCamera(p, layout, W, H, t, empty)
  }

  it("moves the viewport corners on straight lines during zoom-in", () => {
    const cam = make(0.7, 0.35)
    const pts = [1.1, 1.3, 1.5, 1.7].map(cam).map((c) => ({ x: c.vx, y: c.vy }))
    const end = cam(3)
    for (const q of pts) {
      // Collinear with (0,0) → (end.vx, end.vy): cross product ≈ 0.
      expect(Math.abs(q.x * end.vy - q.y * end.vx)).toBeLessThan(1e-3 * W * H)
    }
  })

  it("never reveals space beyond the frame at any scale", () => {
    for (const [fx, fy] of [[0, 0], [1, 1], [1, 0], [0.02, 0.98]]) {
      const cam = make(fx, fy)
      for (let t = 1; t <= 6; t += 0.05) {
        const c = cam(t)
        const vw = W / c.scale
        const vh = H / c.scale
        expect(c.vx).toBeGreaterThanOrEqual(-1e-6)
        expect(c.vy).toBeGreaterThanOrEqual(-1e-6)
        expect(c.vx + vw).toBeLessThanOrEqual(W + 1e-6)
        expect(c.vy + vh).toBeLessThanOrEqual(H + 1e-6)
      }
    }
  })
})
