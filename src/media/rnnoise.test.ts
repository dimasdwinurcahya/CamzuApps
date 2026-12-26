import { describe, expect, it } from "vitest"
import { RNNOISE_RATE, rnnoiseChannel } from "./rnnoise"

// The wasm build only runs in browsers/workers; pretend to be a worker.
;(globalThis as unknown as { WorkerGlobalScope: unknown }).WorkerGlobalScope ??= class {}

const SR = RNNOISE_RATE
const rms = (a: Float32Array, from: number, to: number) => {
  let s = 0
  for (let i = from; i < to; i++) s += a[i] * a[i]
  return Math.sqrt(s / (to - from))
}

describe("rnnoiseChannel", () => {
  it("removes hiss, keeps a voice-like signal and stays sample-aligned", async () => {
    const { Rnnoise } = await import("@shiguredo/rnnoise-wasm")
    const r = await Rnnoise.load()
    const n = SR * 3
    let seed = 7
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1
    const x = new Float32Array(n)
    for (let i = 0; i < n; i++) {
      const voice =
        i >= SR && i < 2 * SR
          ? 0.3 * Math.sin((2 * Math.PI * 180 * i) / SR) * (0.6 + 0.4 * Math.sin((2 * Math.PI * 4 * i) / SR)) +
            0.12 * Math.sin((2 * Math.PI * 720 * i) / SR)
          : 0
      x[i] = voice + 0.02 * rand()
    }
    const y = rnnoiseChannel(x, r)
    expect(y.length).toBe(n)
    expect(rms(y, SR * 0.2, SR * 0.8) / rms(x, SR * 0.2, SR * 0.8)).toBeLessThan(0.5)
    // Alignment: best cross-correlation lag ~ 0 after compensation.
    let best = -Infinity
    let lag = 0
    for (let l = -200; l <= 200; l += 4) {
      let s = 0
      for (let i = SR + 1000; i < 2 * SR - 1000; i += 2) s += x[i] * y[i + l]
      if (s > best) ((best = s), (lag = l))
    }
    expect(Math.abs(lag)).toBeLessThanOrEqual(8)
  }, 30000)
})
