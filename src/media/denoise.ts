import { useEffect, useState } from "react"
import { audioContext, decodeAudio } from "./audio"
import { RNNOISE_RATE } from "./rnnoise"
import type { DenoiseMode } from "../model/types"

/**
 * Microphone noise reduction by spectral gating (all local, no model):
 * 1. STFT (Hann window, 1024 / hop 256).
 * 2. Noise profile per frequency bin = mean magnitude over the quietest 20%
 *    of frames (steady hiss, hum and fan noise dominate those).
 * 3. Wiener-style gain g = max(floor, 1 − (k·noise/|X|)²), smoothed across
 *    neighbouring bins and over time (fast attack, slower release) to avoid
 *    "musical noise".
 * 4. Inverse STFT with weighted overlap-add.
 */
const N = 1024
const HOP = 256
const STRENGTH = 2
const FLOOR = 0.08
/** Share of the quietest frames used to learn the noise profile. */
const QUIET_SHARE = 0.2

function fft(re: Float32Array, im: Float32Array, inverse: boolean) {
  const n = re.length
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1
    for (; j & bit; bit >>= 1) j ^= bit
    j ^= bit
    if (i < j) {
      ;[re[i], re[j]] = [re[j], re[i]]
      ;[im[i], im[j]] = [im[j], im[i]]
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = ((inverse ? 2 : -2) * Math.PI) / len
    const wr = Math.cos(ang)
    const wi = Math.sin(ang)
    for (let i = 0; i < n; i += len) {
      let cr = 1
      let ci = 0
      for (let k = 0; k < len / 2; k++) {
        const a = i + k
        const b = a + len / 2
        const xr = re[b] * cr - im[b] * ci
        const xi = re[b] * ci + im[b] * cr
        re[b] = re[a] - xr
        im[b] = im[a] - xi
        re[a] += xr
        im[a] += xi
        const t = cr * wr - ci * wi
        ci = cr * wi + ci * wr
        cr = t
      }
    }
  }
  if (inverse) for (let i = 0; i < n; i++) ((re[i] /= n), (im[i] /= n))
}

const hann = (() => {
  const w = new Float32Array(N)
  for (let i = 0; i < N; i++) w[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N)
  return w
})()

/** Denoise one channel. Pure; exported for tests. */
export function spectralGate(x: Float32Array): Float32Array {
  const bins = N / 2 + 1
  const frames = Math.max(1, Math.ceil((x.length + N) / HOP))
  // Only magnitudes are kept between passes (the spectrum is recomputed in
  // pass 2) so long recordings stay within memory.
  const mags = new Float32Array(frames * bins)
  const re = new Float32Array(N)
  const im = new Float32Array(N)
  const analyse = (f: number) => {
    const start = f * HOP - N
    for (let i = 0; i < N; i++) {
      const s = start + i
      re[i] = s >= 0 && s < x.length ? x[s] * hann[i] : 0
      im[i] = 0
    }
    fft(re, im, false)
  }
  for (let f = 0; f < frames; f++) {
    analyse(f)
    for (let k = 0; k < bins; k++) mags[f * bins + k] = Math.hypot(re[k], im[k])
  }
  // Noise profile: per-bin mean magnitude over the quietest frames (those
  // are almost certainly background only).
  const energy = Array.from({ length: frames }, (_, f) => {
    let e = 0
    for (let k = 0; k < bins; k++) e += mags[f * bins + k]
    return [e, f] as const
  }).sort((a, b) => a[0] - b[0])
  const quiet = energy.slice(0, Math.max(1, Math.floor(frames * QUIET_SHARE))).map(([, f]) => f)
  const noise = new Float32Array(bins)
  for (const f of quiet) for (let k = 0; k < bins; k++) noise[k] += mags[f * bins + k]
  for (let k = 0; k < bins; k++) noise[k] /= quiet.length
  // Gains with frequency + time smoothing.
  const prev = new Float32Array(bins).fill(1)
  const g = new Float32Array(bins)
  const out = new Float32Array(x.length)
  const norm = new Float32Array(x.length)
  for (let f = 0; f < frames; f++) {
    for (let k = 0; k < bins; k++) {
      const m = mags[f * bins + k] + 1e-9
      const r = (STRENGTH * noise[k]) / m
      g[k] = Math.max(FLOOR, 1 - r * r)
    }
    for (let k = 0; k < bins; k++) {
      const a = g[Math.max(0, k - 1)]
      const b = g[Math.min(bins - 1, k + 1)]
      const sm = 0.25 * a + 0.5 * g[k] + 0.25 * b
      // Fast attack (open quickly for speech), slower release (no pumping).
      prev[k] = sm > prev[k] ? 0.3 * prev[k] + 0.7 * sm : 0.7 * prev[k] + 0.3 * sm
    }
    analyse(f)
    for (let k = 0; k < bins; k++) {
      re[k] *= prev[k]
      im[k] *= prev[k]
    }
    for (let k = 1; k < N / 2; k++) {
      re[N - k] = re[k]
      im[N - k] = -im[k]
    }
    fft(re, im, true)
    const start = f * HOP - N
    for (let i = 0; i < N; i++) {
      const s = start + i
      if (s < 0 || s >= x.length) continue
      out[s] += re[i] * hann[i]
      norm[s] += hann[i] * hann[i]
    }
  }
  for (let i = 0; i < out.length; i++) out[i] = norm[i] > 1e-6 ? out[i] / norm[i] : 0
  return out
}

type Mode = Exclude<DenoiseMode, "off">
const bufCache = new WeakMap<Blob, Map<Mode, Promise<AudioBuffer | null>>>()
const listeners = new Set<(p: number) => void>()

/** Decoded + denoised microphone track (cached per blob and mode). */
export function denoisedAudio(blob: Blob, mode: Mode = "standard"): Promise<AudioBuffer | null> {
  let byMode = bufCache.get(blob)
  if (!byMode) bufCache.set(blob, (byMode = new Map()))
  let p = byMode.get(mode)
  if (!p) {
    p = decodeAudio(blob).then((buf) => (buf ? (mode === "ai" ? aiDenoise(buf) : standardDenoise(buf)) : null))
    // Failed runs shouldn't stay cached.
    p.catch(() => byMode!.delete(mode))
    byMode.set(mode, p)
  }
  return p
}

async function standardDenoise(buf: AudioBuffer) {
  const out = audioContext().createBuffer(buf.numberOfChannels, buf.length, buf.sampleRate)
  for (let c = 0; c < buf.numberOfChannels; c++) {
    await new Promise((r) => setTimeout(r, 0))
    out.copyToChannel(spectralGate(buf.getChannelData(c)) as Float32Array<ArrayBuffer>, c)
  }
  return out
}

/** Resample to 48 kHz (RNNoise's native rate) with the browser's resampler. */
async function to48k(buf: AudioBuffer): Promise<AudioBuffer> {
  if (buf.sampleRate === RNNOISE_RATE) return buf
  const len = Math.ceil(buf.duration * RNNOISE_RATE)
  const ctx = new OfflineAudioContext(buf.numberOfChannels, len, RNNOISE_RATE)
  const src = ctx.createBufferSource()
  src.buffer = buf
  src.connect(ctx.destination)
  src.start()
  return ctx.startRendering()
}

let worker: Worker | null = null
let nextId = 0
async function aiDenoise(buf: AudioBuffer): Promise<AudioBuffer> {
  const b48 = await to48k(buf)
  worker ??= new Worker(new URL("./rnnoise.worker.ts", import.meta.url), { type: "module" })
  const w = worker
  const id = ++nextId
  const channels = Array.from({ length: b48.numberOfChannels }, (_, c) => b48.getChannelData(c).slice())
  const out = await new Promise<Float32Array[]>((resolve, reject) => {
    const on = (e: MessageEvent) => {
      const m = e.data
      if (m.id !== id) return
      if (m.type === "progress") listeners.forEach((l) => l(m.progress))
      else {
        w.removeEventListener("message", on)
        if (m.type === "done") resolve(m.channels)
        else reject(new Error(`AI denoise failed: ${m.message}`))
      }
    }
    w.addEventListener("message", on)
    w.addEventListener("error", (e) => reject(new Error(e.message || "AI denoise failed to load")), { once: true })
    w.postMessage({ id, channels }, channels.map((c) => c.buffer))
  })
  const res = audioContext().createBuffer(out.length, b48.length, RNNOISE_RATE)
  out.forEach((c, i) => res.copyToChannel(c as Float32Array<ArrayBuffer>, i))
  return res
}

function wav(buf: AudioBuffer): Blob {
  const ch = buf.numberOfChannels
  const len = buf.length
  const data = new DataView(new ArrayBuffer(44 + len * ch * 2))
  const str = (o: number, s: string) => [...s].forEach((c, i) => data.setUint8(o + i, c.charCodeAt(0)))
  str(0, "RIFF")
  data.setUint32(4, 36 + len * ch * 2, true)
  str(8, "WAVE")
  str(12, "fmt ")
  data.setUint32(16, 16, true)
  data.setUint16(20, 1, true)
  data.setUint16(22, ch, true)
  data.setUint32(24, buf.sampleRate, true)
  data.setUint32(28, buf.sampleRate * ch * 2, true)
  data.setUint16(32, ch * 2, true)
  data.setUint16(34, 16, true)
  str(36, "data")
  data.setUint32(40, len * ch * 2, true)
  const chans = Array.from({ length: ch }, (_, c) => buf.getChannelData(c))
  let o = 44
  for (let i = 0; i < len; i++)
    for (let c = 0; c < ch; c++) {
      const v = Math.max(-1, Math.min(1, chans[c][i]))
      data.setInt16(o, v < 0 ? v * 0x8000 : v * 0x7fff, true)
      o += 2
    }
  return new Blob([data], { type: "audio/wav" })
}

const urlCache = new WeakMap<Blob, Map<Mode, Promise<string | null>>>()

/** Preview URL for the denoised mic, or null while it is being processed. */
export function useDenoisedUrl(blob: Blob | null, mode: DenoiseMode) {
  const [url, setUrl] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState(0)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    setUrl(null)
    setError(null)
    if (!blob || mode === "off") return
    let live = true
    setBusy(true)
    setProgress(0)
    const onP = (p: number) => live && setProgress(p)
    if (mode === "ai") listeners.add(onP)
    let byMode = urlCache.get(blob)
    if (!byMode) urlCache.set(blob, (byMode = new Map()))
    let p = byMode.get(mode)
    if (!p) {
      p = denoisedAudio(blob, mode).then((b) => (b ? URL.createObjectURL(wav(b)) : null))
      p.catch(() => byMode!.delete(mode))
      byMode.set(mode, p)
    }
    p.then((u) => live && setUrl(u))
      .catch((e) => live && setError((e as Error).message))
      .finally(() => live && setBusy(false))
    return () => {
      live = false
      listeners.delete(onP)
    }
  }, [blob, mode])
  return { url, busy, progress, error }
}
