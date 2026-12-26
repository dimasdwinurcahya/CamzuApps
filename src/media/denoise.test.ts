import { describe, expect, it } from "vitest"
import { spectralGate } from "./denoise"

const SR = 16000
const rms = (a: Float32Array, from = 0, to = a.length) => {
  let s = 0
  for (let i = from; i < to; i++) s += a[i] * a[i]
  return Math.sqrt(s / (to - from))
}
// Deterministic white noise.
function noise(n: number, amp: number) {
  let seed = 1
  const out = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    seed = (seed * 16807) % 2147483647
    out[i] = ((seed / 2147483647) * 2 - 1) * amp
  }
  return out
}

describe("spectralGate", () => {
  const n = SR * 3
  const hiss = noise(n, 0.05)
  // "Speech": a 300 Hz tone only in the middle second.
  const x = new Float32Array(n)
  for (let i = 0; i < n; i++)
    x[i] = hiss[i] + (i >= SR && i < 2 * SR ? 0.4 * Math.sin((2 * Math.PI * 300 * i) / SR) : 0)
  const y = spectralGate(x)

  it("keeps the length", () => expect(y.length).toBe(x.length))

  it("strongly reduces noise in silent parts", () => {
    expect(rms(y, 0, SR * 0.8) / rms(x, 0, SR * 0.8)).toBeLessThan(0.3)
  })

  it("preserves the signal", () => {
    const keep = rms(y, SR * 1.2, SR * 1.8) / rms(x, SR * 1.2, SR * 1.8)
    expect(keep).toBeGreaterThan(0.85)
    expect(keep).toBeLessThan(1.1)
  })
})
