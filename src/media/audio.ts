import type { Project } from "../model/types"
import { outputDuration, timePieces } from "../model/timeline"

let sharedCtx: AudioContext | null = null
export function audioContext() {
  if (!sharedCtx) sharedCtx = new AudioContext()
  return sharedCtx
}

const decodeCache = new Map<Blob, Promise<AudioBuffer | null>>()

/** Decode the audio track of a media blob (returns null when it has none). */
export function decodeAudio(blob: Blob): Promise<AudioBuffer | null> {
  const hit = decodeCache.get(blob)
  if (hit) return hit
  const p = blob
    .arrayBuffer()
    .then((buf) => audioContext().decodeAudioData(buf))
    .catch(() => null)
  decodeCache.set(blob, p)
  return p
}

/** Max-abs peaks per bucket, normalized to the loudest bucket. */
export function computePeaks(
  buf: AudioBuffer,
  buckets: number,
  offset = 0,
  total = buf.duration,
): Float32Array {
  const out = new Float32Array(buckets)
  const sr = buf.sampleRate
  const chans = Array.from({ length: buf.numberOfChannels }, (_, i) =>
    buf.getChannelData(i),
  )
  for (let b = 0; b < buckets; b++) {
    const t0 = (b / buckets) * total - offset
    const t1 = ((b + 1) / buckets) * total - offset
    const s0 = Math.max(0, Math.floor(t0 * sr))
    const s1 = Math.min(buf.length, Math.ceil(t1 * sr))
    let m = 0
    const stride = Math.max(1, Math.floor((s1 - s0) / 400))
    for (const ch of chans)
      for (let s = s0; s < s1; s += stride) m = Math.max(m, Math.abs(ch[s]))
    out[b] = m
  }
  let max = 0
  for (const v of out) max = Math.max(max, v)
  if (max > 0) for (let i = 0; i < out.length; i++) out[i] /= max
  return out
}

/** A short synthesized mouse click: filtered noise burst + a tiny tick. */
export function makeClickBuffer(ctx: BaseAudioContext) {
  const sr = ctx.sampleRate
  const len = Math.floor(sr * 0.05)
  const buf = ctx.createBuffer(1, len, sr)
  const d = buf.getChannelData(0)
  let seed = 1234567
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1
  for (let i = 0; i < len; i++) {
    const t = i / sr
    const env = Math.exp(-t * 180)
    d[i] = (rnd() * 0.5 + Math.sin(2 * Math.PI * 3200 * t) * 0.5) * env * 0.8
  }
  return buf
}

let clickBuf: AudioBuffer | null = null
export function playClick(volume: number) {
  const ctx = audioContext()
  if (ctx.state === "suspended") ctx.resume()
  clickBuf ??= makeClickBuffer(ctx)
  const src = ctx.createBufferSource()
  src.buffer = clickBuf
  const g = ctx.createGain()
  g.gain.value = volume
  src.connect(g).connect(ctx.destination)
  src.start()
}

export const EXPORT_SAMPLE_RATE = 48000

/**
 * Render the final stereo mix (system + mic + click sounds) for the kept
 * ranges of the project, laid end-to-end on the output timeline.
 */
export async function renderMix(
  p: Project,
  system: AudioBuffer | null,
  mic: AudioBuffer | null,
  micVolume = p.audio.mic,
): Promise<AudioBuffer | null> {
  const ranges = timePieces(p)
  const total = outputDuration(p)
  const clicks = p.audio.clickSound
    ? p.events.filter((e) => e.type === "down")
    : []
  if ((!system && !mic && clicks.length === 0) || total <= 0) return null
  const ctx = new OfflineAudioContext(
    2,
    Math.ceil(total * EXPORT_SAMPLE_RATE),
    EXPORT_SAMPLE_RATE,
  )
  const sources: [AudioBuffer | null, number, number][] = [
    [system, p.audio.system, 0],
    [mic, micVolume, p.sources.micOffset],
  ]
  const clickBuffer = clicks.length ? makeClickBuffer(ctx) : null
  let out = 0
  for (const [a, b, rate = 1, gain = 1] of ranges) {
    for (const [buf, v, offset] of sources) {
      const vol = v * gain
      if (!buf || vol <= 0) continue
      // Source time s corresponds to buffer time s - offset.
      const bufStart = a - offset
      const skip = Math.max(0, -bufStart)
      const from = Math.max(0, bufStart)
      const len = b - a - skip
      if (len <= 0 || from >= buf.duration) continue
      const node = ctx.createBufferSource()
      node.buffer = buf
      // Speed segments play faster/slower (pitch follows, like a tape).
      node.playbackRate.value = rate
      const g = ctx.createGain()
      g.gain.value = vol
      node.connect(g).connect(ctx.destination)
      node.start(out + skip / rate, from, Math.min(len, buf.duration - from))
    }
    if (clickBuffer) {
      for (const c of clicks) {
        if (c.t < a || c.t >= b) continue
        const node = ctx.createBufferSource()
        node.buffer = clickBuffer
        const g = ctx.createGain()
        g.gain.value = p.audio.clickVolume * gain
        node.connect(g).connect(ctx.destination)
        node.start(out + (c.t - a) / rate)
      }
    }
    out += (b - a) / rate
  }
  return ctx.startRendering()
}
