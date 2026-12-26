/** RNNoise expects 48 kHz, 16-bit-scaled samples in 480-sample frames. */
export const RNNOISE_RATE = 48000
/** Measured output latency of the model (two frames); compensated below. */
export const RNNOISE_DELAY = 960

interface DenoiseStateLike {
  processFrame(frame: Float32Array): number
  destroy(): void
}
export interface RnnoiseLike {
  frameSize: number
  createDenoiseState(): DenoiseStateLike
}

/**
 * Run one 48 kHz channel through RNNoise. Pads the tail so the model's
 * latency can be removed, keeping the result sample-aligned with the input.
 */
export function rnnoiseChannel(
  x: Float32Array,
  r: RnnoiseLike,
  onProgress?: (done: number) => void,
): Float32Array {
  const F = r.frameSize
  const total = Math.ceil((x.length + RNNOISE_DELAY) / F) * F
  const out = new Float32Array(x.length)
  const st = r.createDenoiseState()
  const frame = new Float32Array(F)
  try {
    for (let i = 0; i < total; i += F) {
      for (let k = 0; k < F; k++) {
        const s = i + k
        frame[k] = s < x.length ? x[s] * 32768 : 0
      }
      st.processFrame(frame)
      for (let k = 0; k < F; k++) {
        const s = i + k - RNNOISE_DELAY
        if (s >= 0 && s < out.length) out[s] = frame[k] / 32768
      }
      if (onProgress && i % (F * 500) === 0) onProgress(i / total)
    }
  } finally {
    st.destroy()
  }
  return out
}
