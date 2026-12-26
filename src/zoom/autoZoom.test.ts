import { describe, expect, it } from "vitest"
import { autoZoom, segmentRamp, zoomAt } from "./autoZoom"
import type { CursorEvent } from "../model/types"

const click = (t: number, x = 0.5, y = 0.5): CursorEvent => ({
  t,
  x,
  y,
  type: "down",
})
const move = (t: number, x = 0.5, y = 0.5): CursorEvent => ({
  t,
  x,
  y,
  type: "move",
})

describe("autoZoom", () => {
  it("ignores a single isolated click", () => {
    expect(autoZoom([click(2), click(10, 0.1, 0.1)], 20, 2)).toHaveLength(0)
  })

  it("zooms on two clicks within 3 seconds", () => {
    const segs = autoZoom([click(2), click(4.5, 0.55, 0.5)], 20, 2)
    expect(segs).toHaveLength(1)
    expect(segs[0].start).toBeCloseTo(1.4)
    expect(segs[0].end).toBeCloseTo(5.7)
    expect(segs[0].depth).toBe(2)
  })

  it("does not chain clicks in different areas", () => {
    expect(autoZoom([click(2, 0.1, 0.1), click(3, 0.9, 0.9)], 20, 2)).toHaveLength(0)
  })

  it("does not zoom when clicks are more than 3 seconds apart", () => {
    expect(autoZoom([click(2), click(5.5)], 20, 2)).toHaveLength(0)
  })

  it("holds while the pointer keeps moving in the area", () => {
    const segs = autoZoom(
      [click(2), click(3), move(3.8, 0.52), move(5, 0.55), move(6.2, 0.5)],
      20,
      2,
    )
    expect(segs).toHaveLength(1)
    expect(segs[0].end).toBeCloseTo(7.4)
  })

  it("stops holding when the pointer leaves the area", () => {
    const [s] = autoZoom([click(2), click(3), move(4, 0.95, 0.95)], 20, 2)
    expect(s.end).toBeCloseTo(4.2)
  })

  it("never produces overlapping segments", () => {
    const segs = autoZoom(
      [click(2), click(3), click(7, 0.1, 0.9), click(8, 0.1, 0.9)],
      20,
      2,
    )
    for (let i = 1; i < segs.length; i++)
      expect(segs[i].start).toBeGreaterThanOrEqual(segs[i - 1].end)
  })

  it("clamps to the recording bounds", () => {
    const [s] = autoZoom([click(0.1), click(0.5)], 1, 2)
    expect(s.start).toBe(0)
    expect(s.end).toBeLessThanOrEqual(1)
  })
})

describe("zoom interpolation", () => {
  const seg = {
    id: "a",
    start: 1,
    end: 4,
    depth: 2,
    target: "auto" as const,
    track: 0,
  }
  it("ramps in and out", () => {
    expect(segmentRamp(seg, 0.5)).toBe(0)
    expect(segmentRamp(seg, 2.5)).toBe(1)
    expect(segmentRamp(seg, 1.1)).toBeGreaterThan(0)
    expect(segmentRamp(seg, 1.1)).toBeLessThan(1)
  })
  it("computes scale from depth", () => {
    expect(zoomAt([seg], 2.5).scale).toBe(2)
    expect(zoomAt([seg], 2.5, false).scale).toBe(1)
  })
})
