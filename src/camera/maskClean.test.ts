import { describe, expect, it } from "vitest"
import { cleanMask } from "./maskClean"

const W = 40
const H = 40
const blank = () => new Uint8ClampedArray(W * H)

describe("cleanMask", () => {
  it("fills small holes inside the person", () => {
    const a = blank()
    for (let y = 5; y < 35; y++) for (let x = 5; x < 35; x++) a[y * W + x] = 255
    a[20 * W + 20] = 0
    expect(cleanMask(a, W, H, null)[20 * W + 20]).toBeGreaterThan(200)
  })

  it("removes small detached blobs and faint noise", () => {
    const a = blank()
    for (let y = 5; y < 35; y++) for (let x = 5; x < 25; x++) a[y * W + x] = 255
    for (let y = 2; y < 4; y++) for (let x = 36; x < 38; x++) a[y * W + x] = 255
    a[38 * W + 2] = 60
    const out = cleanMask(a, W, H, null)
    expect(out[3 * W + 37]).toBe(0)
    expect(out[38 * W + 2]).toBe(0)
    expect(out[20 * W + 15]).toBe(255)
  })
})
