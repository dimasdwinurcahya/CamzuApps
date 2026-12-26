import { env, pipeline } from "@huggingface/transformers"

/**
 * Runs Whisper (transformers.js) off the main thread. Model files are fetched
 * once from the Hugging Face hub and cached by the browser; inference is local.
 */

type Asr = (audio: Float32Array, opts: Record<string, unknown>) => Promise<{
  text: string
  chunks?: { text: string; timestamp: [number, number | null] }[]
}>

let asr: Asr | null = null
let device: "webgpu" | "wasm" = "wasm"
let wordTimestamps = true

const post = (m: unknown) => (self as unknown as Worker).postMessage(m)

async function load(model: string) {
  env.allowLocalModels = false
  if (env.backends.onnx?.wasm) {
    // transformers.js points the ONNX runtime at a CDN by default. Clearing it
    // makes the runtime use the WASM file Vite bundles with the app, which keeps
    // inference offline and is required inside the Chrome extension (MV3 CSP).
    env.useWasmCache = false
    env.backends.onnx.wasm.wasmPaths = undefined as unknown as string
  }
  const progress_callback = (e: { status: string; file?: string; loaded?: number; total?: number }) => {
    if (e.status === "progress" || e.status === "done") {
      post({ type: "download", file: e.file, loaded: e.loaded ?? 0, total: e.total ?? 0, status: e.status })
    }
  }
  const gpu = (navigator as unknown as { gpu?: { requestAdapter: () => Promise<unknown> } }).gpu
  const adapter = gpu ? await gpu.requestAdapter().catch(() => null) : null
  if (adapter) {
    try {
      asr = (await pipeline("automatic-speech-recognition", model, {
        device: "webgpu",
        dtype: { encoder_model: "fp32", decoder_model_merged: "q4" },
        progress_callback,
      })) as unknown as Asr
      device = "webgpu"
      return
    } catch (e) {
      post({ type: "log", message: `WebGPU unavailable, using WASM: ${(e as Error).message}` })
    }
  }
  asr = (await pipeline("automatic-speech-recognition", model, {
    device: "wasm",
    dtype: "q8",
    progress_callback,
  })) as unknown as Asr
  device = "wasm"
}

async function run(audio: Float32Array, language?: string) {
  const base = { task: "transcribe", ...(language ? { language } : {}) }
  if (wordTimestamps) {
    try {
      const out = await asr!(audio, { ...base, return_timestamps: "word" })
      return { kind: "words" as const, chunks: out.chunks ?? [] }
    } catch (e) {
      wordTimestamps = false
      post({ type: "log", message: `Word timings failed, using segments: ${(e as Error).message}` })
    }
  }
  const out = await asr!(audio, { ...base, return_timestamps: true })
  return { kind: "segments" as const, chunks: out.chunks ?? [{ text: out.text, timestamp: [0, audio.length / 16000] }] }
}

self.onmessage = async (e: MessageEvent) => {
  const m = e.data
  try {
    if (m.type === "load") {
      await load(m.model)
      post({ type: "ready", device })
    } else if (m.type === "run") {
      const res = await run(m.audio, m.language)
      post({ type: "result", id: m.id, ...res })
    }
  } catch (err) {
    post({ type: "error", id: m.id, message: (err as Error)?.message ?? String(err) })
  }
}
