import { describe, expect, it } from "vitest"
import { captionAt, groupSegments, groupWords } from "./group"

const w = (text: string, start: number, end = start + 0.3) => ({ text, start, end })

describe("groupWords", () => {
  it("joins words and keeps timings", () => {
    const [c] = groupWords([w(" Hello", 1), w(" world", 1.35)])
    expect(c.text).toBe("Hello world")
    expect(c.start).toBe(1)
    expect(c.end).toBeCloseTo(1.65)
    expect(c.words).toHaveLength(2)
  })

  it("breaks on pauses and sentence ends", () => {
    const caps = groupWords([w("One.", 0), w("Two", 0.4), w("three", 2.5)])
    expect(caps.map((c) => c.text)).toEqual(["One.", "Two", "three"])
  })

  it("respects the word limit", () => {
    const words = Array.from({ length: 12 }, (_, i) => w(`w${i}`, i * 0.3, i * 0.3 + 0.25))
    const caps = groupWords(words, { maxWords: 5 })
    expect(caps.map((c) => c.words!.length)).toEqual([5, 5, 2])
  })
})

describe("groupSegments", () => {
  it("splits long segments proportionally", () => {
    const caps = groupSegments([{ text: "a ".repeat(30).trim(), start: 0, end: 6 }], 20)
    expect(caps.length).toBeGreaterThan(1)
    expect(caps[0].start).toBe(0)
    expect(caps[caps.length - 1].end).toBeCloseTo(6)
  })
})

describe("captionAt", () => {
  it("finds the caption under the playhead", () => {
    const caps = groupWords([w("Hi", 1), w("there.", 1.3), w("Bye", 4)])
    expect(captionAt(caps, 1.2)?.text).toBe("Hi there.")
    expect(captionAt(caps, 3)).toBeUndefined()
  })
})
