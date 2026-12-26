import { ArrayBufferTarget, Muxer } from "mp4-muxer"
import type { Project } from "../model/types"
import type { LoadedMedia } from "../media/assets"
import { compose, outputSize } from "../engine/compose"
import { rateAt } from "../model/segments"
import { outputDuration, outputToSource, timePieces } from "../model/timeline"
import { decodeAudio, EXPORT_SAMPLE_RATE, renderMix } from "../media/audio"
import { denoisedAudio } from "../media/denoise"
import { denoiseModeOf } from "../model/types"
import { createFrameSource } from "./frameSource"

export interface ExportProgress {
  phase: string
  progress: number
}

export interface ExportResult {
  blob: Blob
  filename: string
  width: number
  height: number
}

type OnProgress = (p: ExportProgress) => void

class Cancelled extends Error {
  constructor() {
    super("Export cancelled")
  }
}
export const isCancelled = (e: unknown) => e instanceof Cancelled

const check = (signal: AbortSignal) => {
  if (signal.aborted) throw new Cancelled()
}

function makeCanvas(w: number, h: number) {
  const c = document.createElement("canvas")
  c.width = w
  c.height = h
  const ctx = c.getContext("2d", { alpha: false, willReadFrequently: false })!
  return { c, ctx }
}

const avcLevel = (w: number, h: number) => {
  const px = w * h
  if (px <= 1280 * 720) return "1f"
  if (px <= 1920 * 1088) return "2a"
  if (px <= 2560 * 1440) return "32"
  return "33"
}

async function pickVideoCodec(
  w: number,
  h: number,
  bitrate: number,
  fps: number,
) {
  const lvl = avcLevel(w, h)
  const candidates: { codec: string; mux: "avc" | "vp9" }[] = [
    { codec: `avc1.6400${lvl}`, mux: "avc" },
    { codec: `avc1.4d00${lvl}`, mux: "avc" },
    { codec: `avc1.4200${lvl}`, mux: "avc" },
    { codec: "vp09.00.50.08", mux: "vp9" },
    { codec: "vp09.00.40.08", mux: "vp9" },
  ]
  for (const c of candidates) {
    const config: VideoEncoderConfig = {
      codec: c.codec,
      width: w,
      height: h,
      bitrate,
      framerate: fps,
    }
    if (c.mux === "avc") config.avc = { format: "avc" }
    try {
      const s = await VideoEncoder.isConfigSupported(config)
      if (s.supported) return { config, mux: c.mux }
    } catch {
      /* try next */
    }
  }
  throw new Error("No supported video encoder found in this browser.")
}

async function pickAudioCodec() {
  if (typeof AudioEncoder === "undefined") return null
  const options: { codec: string; mux: "aac" | "opus" }[] = [
    { codec: "mp4a.40.2", mux: "aac" },
    { codec: "opus", mux: "opus" },
  ]
  for (const o of options) {
    const config: AudioEncoderConfig = {
      codec: o.codec,
      sampleRate: EXPORT_SAMPLE_RATE,
      numberOfChannels: 2,
      bitrate: 160_000,
    }
    try {
      const s = await AudioEncoder.isConfigSupported(config)
      if (s.supported) return { config, mux: o.mux }
    } catch {
      /* try next */
    }
  }
  return null
}

async function buildMix(p: Project, media: LoadedMedia) {
  const [system, mic] = await Promise.all([
    media.screenBlob ? decodeAudio(media.screenBlob) : null,
    media.micBlob
      ? denoiseModeOf(p.audio) !== "off"
        ? denoisedAudio(media.micBlob, denoiseModeOf(p.audio) as "standard" | "ai")
        : decodeAudio(media.micBlob)
      : null,
  ])
  return renderMix(p, system, mic)
}

export const supportsWebCodecs = () =>
  typeof VideoEncoder !== "undefined" && typeof VideoFrame !== "undefined"

export async function exportVideo(
  p: Project,
  media: LoadedMedia,
  onProgress: OnProgress,
  signal: AbortSignal,
): Promise<ExportResult> {
  if (!supportsWebCodecs())
    return exportWebmRealtime(p, media, onProgress, signal)
  const fps = p.export.fps
  const showCamera = p.export.showCamera
  onProgress({ phase: "Preparing media", progress: 0 })
  const src = await createFrameSource(p, media, showCamera)
  try {
    const { w, h } = outputSize(
      p,
      src.assets.screen.width,
      src.assets.screen.height,
      p.export.resolution,
    )
    const bpp = 0.04 + 0.16 * p.export.quality
    const bitrate = Math.round(w * h * fps * bpp)
    const video = await pickVideoCodec(w, h, bitrate, fps)
    onProgress({ phase: "Mixing audio", progress: 0.01 })
    const [mix, audioCodec] = await Promise.all([
      buildMix(p, media),
      pickAudioCodec(),
    ])
    check(signal)
    const useAudio = !!(mix && audioCodec)

    const target = new ArrayBufferTarget()
    const muxer = new Muxer({
      target,
      video: { codec: video.mux, width: w, height: h, frameRate: fps },
      audio: useAudio
        ? {
            codec: audioCodec!.mux,
            numberOfChannels: 2,
            sampleRate: EXPORT_SAMPLE_RATE,
          }
        : undefined,
      fastStart: "in-memory",
      firstTimestampBehavior: "offset",
    })

    let encodeError: Error | null = null
    const venc = new VideoEncoder({
      output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
      error: (e) => (encodeError = e),
    })
    venc.configure(video.config)

    if (useAudio) {
      const aenc = new AudioEncoder({
        output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
        error: (e) => (encodeError = e),
      })
      aenc.configure(audioCodec!.config)
      const CH = 4800
      const l = mix!.getChannelData(0)
      const r = mix!.getChannelData(1)
      for (let i = 0; i < mix!.length; i += CH) {
        const n = Math.min(CH, mix!.length - i)
        const data = new Float32Array(n * 2)
        data.set(l.subarray(i, i + n), 0)
        data.set(r.subarray(i, i + n), n)
        const ad = new AudioData({
          format: "f32-planar",
          sampleRate: EXPORT_SAMPLE_RATE,
          numberOfFrames: n,
          numberOfChannels: 2,
          timestamp: Math.round((i / EXPORT_SAMPLE_RATE) * 1e6),
          data,
        })
        aenc.encode(ad)
        ad.close()
      }
      await aenc.flush()
      aenc.close()
    }

    const ranges = timePieces(p)
    const total = outputDuration(p)
    const frames = Math.max(1, Math.round(total * fps))
    const { c, ctx } = makeCanvas(w, h)
    const opts = { showCamera, showCaptions: p.export.showCaptions }
    for (let i = 0; i < frames; i++) {
      check(signal)
      if (encodeError) throw encodeError
      const t = outputToSource(ranges, i / fps)
      await src.seek(t)
      compose(ctx, w, h, p, t, src.assets, opts)
      const frame = new VideoFrame(c, {
        timestamp: Math.round((i * 1e6) / fps),
        duration: Math.round(1e6 / fps),
      })
      venc.encode(frame, { keyFrame: i % (fps * 2) === 0 })
      frame.close()
      while (venc.encodeQueueSize > 8)
        await new Promise((r) => setTimeout(r, 4))
      if (i % 3 === 0)
        onProgress({
          phase: `Rendering frame ${i + 1} of ${frames}`,
          progress: 0.02 + (0.96 * i) / frames,
        })
    }
    onProgress({ phase: "Finalizing", progress: 0.98 })
    await venc.flush()
    venc.close()
    if (encodeError) throw encodeError
    muxer.finalize()
    return {
      blob: new Blob([target.buffer], { type: "video/mp4" }),
      filename: `${p.name}.mp4`,
      width: w,
      height: h,
    }
  } finally {
    src.dispose()
  }
}

/** Fallback for browsers without WebCodecs: real-time capture of the canvas. */
async function exportWebmRealtime(
  p: Project,
  media: LoadedMedia,
  onProgress: OnProgress,
  signal: AbortSignal,
): Promise<ExportResult> {
  const fps = 30
  const src = await createFrameSource(p, media, p.export.showCamera)
  try {
    const { w, h } = outputSize(
      p,
      src.assets.screen.width,
      src.assets.screen.height,
      p.export.resolution,
    )
    const { c, ctx } = makeCanvas(w, h)
    const stream = c.captureStream(fps)
    const mix = await buildMix(p, media)
    const ac = new AudioContext({ sampleRate: EXPORT_SAMPLE_RATE })
    if (mix) {
      const dest = ac.createMediaStreamDestination()
      dest.stream.getAudioTracks().forEach((t) => stream.addTrack(t))
      const node = ac.createBufferSource()
      node.buffer = mix
      node.connect(dest)
      node.start()
    }
    const mime = [
      "video/webm;codecs=vp9,opus",
      "video/webm;codecs=vp8,opus",
      "video/webm",
    ].find((m) => MediaRecorder.isTypeSupported(m))
    const rec = new MediaRecorder(stream, {
      mimeType: mime,
      videoBitsPerSecond: Math.round(w * h * fps * 0.12),
    })
    const chunks: Blob[] = []
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data)
    const stopped = new Promise<void>((r) => (rec.onstop = () => r()))
    const ranges = timePieces(p)
    const total = outputDuration(p)
    rec.start(1000)
    const start = performance.now()
    await new Promise<void>((resolve) => {
      const loop = () => {
        const out = (performance.now() - start) / 1000
        if (signal.aborted || out >= total) return resolve()
        const t = outputToSource(ranges, out)
        for (const [v, vt] of [
          [src.screenVid, t],
          [src.camVid, src.camTime(t)],
        ] as const) {
          if (!v) continue
          v.playbackRate = rateAt(p, t)
          if (v.paused) v.play().catch(() => {})
          if (Math.abs(v.currentTime - vt) > 0.3)
            v.currentTime = Math.max(0, vt)
        }
        compose(ctx, w, h, p, t, src.assets, {
          showCamera: p.export.showCamera,
          showCaptions: p.export.showCaptions,
        })
        onProgress({
          phase: "Recording in real time (WebCodecs unavailable)",
          progress: out / total,
        })
        requestAnimationFrame(loop)
      }
      loop()
    })
    rec.stop()
    await stopped
    ac.close()
    check(signal)
    return {
      blob: new Blob(chunks, { type: "video/webm" }),
      filename: `${p.name}.webm`,
      width: w,
      height: h,
    }
  } finally {
    src.dispose()
  }
}

export async function exportGif(
  p: Project,
  media: LoadedMedia,
  onProgress: OnProgress,
  signal: AbortSignal,
): Promise<ExportResult> {
  const fps = p.export.gifFps
  onProgress({ phase: "Preparing media", progress: 0 })
  const src = await createFrameSource(p, media, p.export.showCamera)
  const worker = new Worker(new URL("./gif.worker.ts", import.meta.url), {
    type: "module",
  })
  try {
    const full = outputSize(
      p,
      src.assets.screen.width,
      src.assets.screen.height,
      "1080p",
    )
    const w = p.export.gifWidth
    const h = Math.round((w * full.h) / full.w / 2) * 2
    const { c, ctx } = makeCanvas(w, h)
    const ranges = timePieces(p)
    const total = outputDuration(p)
    const frames = Math.max(1, Math.round(total * fps))
    let pending = 0
    let resolveAck: (() => void) | null = null
    let resolveDone: ((b: Uint8Array) => void) | null = null
    worker.onmessage = (e) => {
      if (e.data.type === "ack") {
        pending--
        resolveAck?.()
      } else if (e.data.type === "done") resolveDone?.(e.data.bytes)
    }
    const delay = Math.round(1000 / fps)
    for (let i = 0; i < frames; i++) {
      check(signal)
      const t = outputToSource(ranges, i / fps)
      await src.seek(t)
      compose(ctx, w, h, p, t, src.assets, { showCamera: p.export.showCamera, showCaptions: p.export.showCaptions })
      const data = ctx.getImageData(0, 0, w, h).data
      pending++
      worker.postMessage(
        { type: "frame", buffer: data.buffer, width: w, height: h, delay },
        [data.buffer],
      )
      while (pending > 4) await new Promise<void>((r) => (resolveAck = r))
      onProgress({
        phase: `Encoding frame ${i + 1} of ${frames}`,
        progress: (0.95 * i) / frames,
      })
    }
    while (pending > 0) await new Promise<void>((r) => (resolveAck = r))
    onProgress({ phase: "Finalizing GIF", progress: 0.97 })
    const bytes = await new Promise<Uint8Array>((r) => {
      resolveDone = r
      worker.postMessage({ type: "finish" })
    })
    return {
      blob: new Blob([bytes as BlobPart], { type: "image/gif" }),
      filename: `${p.name}.gif`,
      width: w,
      height: h,
    }
  } finally {
    worker.terminate()
    src.dispose()
  }
}
