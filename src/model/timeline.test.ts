import { describe, expect, it } from "vitest"
import { outputDuration, outputToSource, sourceToOutput, timePieces } from "./timeline"
import type { FxSegment } from "./types"

const base = { duration: 10, trim: { start: 0, end: 10 }, cuts: [] }

describe("speed / audio segments", () => {
  const segments: FxSegment[] = [
    { id: "s", kind: "speed", start: 2, end: 6, track: 0, rate: 2 },
    { id: "a", kind: "audio", start: 7, end: 8, track: 1, volume: 0 },
  ]
  const p = { ...base, segments }

  it("shortens the output by the sped-up part", () => {
    expect(outputDuration(p)).toBeCloseTo(8)
  })

  it("maps output time through the speed segment", () => {
    const pieces = timePieces(p)
    expect(outputToSource(pieces, 1)).toBeCloseTo(1)
    expect(outputToSource(pieces, 3)).toBeCloseTo(4)
    expect(outputToSource(pieces, 4.5)).toBeCloseTo(6.5)
    expect(sourceToOutput(pieces, 6)).toBeCloseTo(4)
  })

  it("carries the audio gain on its piece", () => {
    const muted = timePieces(p).find(([a, b]) => a >= 7 && b <= 8)
    expect(muted?.[3]).toBe(0)
  })
})
