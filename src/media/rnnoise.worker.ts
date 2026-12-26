import { Rnnoise } from "@shiguredo/rnnoise-wasm"
import { rnnoiseChannel } from "./rnnoise"

/** Runs RNNoise (WebAssembly, bundled with the app) off the main thread. */
let model: Promise<Rnnoise> | null = null

self.onmessage = async (e: MessageEvent<{ id: number; channels: Float32Array[] }>) => {
  const { id, channels } = e.data
  try {
    model ??= Rnnoise.load()
    const r = await model
    const out = channels.map((c, i) =>
      rnnoiseChannel(c, r, (p) =>
        self.postMessage({ id, type: "progress", progress: (i + p) / channels.length }),
      ),
    )
    ;(self as unknown as Worker).postMessage({ id, type: "done", channels: out }, out.map((c) => c.buffer))
  } catch (err) {
    self.postMessage({ id, type: "error", message: (err as Error)?.message ?? String(err) })
  }
}
