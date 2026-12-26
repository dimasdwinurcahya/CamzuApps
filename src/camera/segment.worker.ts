import { env, pipeline, RawImage } from "@huggingface/transformers"

/** Person matting (MODNet) in a worker; returns one alpha plane per frame. */
type Remover = (img: RawImage) => Promise<RawImage[] | RawImage>
let remover: Remover | null = null
const post = (m: unknown, t?: Transferable[]) =>
  (self as unknown as Worker).postMessage(m, t ?? [])

async function load() {
  env.allowLocalModels = false
  if (env.backends.onnx?.wasm) {
    env.useWasmCache = false
    env.backends.onnx.wasm.wasmPaths = (undefined as unknown as string)
  }
  const progress_callback = (e: {
    status: string
    file?: string
    loaded?: number
    total?: number
  }) => {
    if (e.status === "progress" || e.status === "done")
      post({
        type: "download",
        file: e.file,
        loaded: e.loaded ?? 0,
        total: e.total ?? 0,
      })
  }
  const gpu = (navigator as unknown as {
    gpu?: { requestAdapter: () => Promise<unknown> }
  }).gpu
  const adapter = gpu ? await gpu.requestAdapter().catch(() => null) : null
  const make = (device: "webgpu" | "wasm") =>
    (pipeline as any)("background-removal", "Xenova/modnet", {
      device,
      dtype: "fp32",
      progress_callback,
    }) as Promise<Remover>
  if (adapter) {
    try {
      remover = await make("webgpu")
      return "webgpu"
    } catch {
      /* fall through to WASM */
    }
  }
  remover = await make("wasm")
  return "wasm"
}

self.onmessage = async (e: MessageEvent) => {
  const m = e.data
  try {
    if (m.type === "load") post({ type: "ready", device: await load() })
    else if (m.type === "frame") {
      const img = new RawImage(
        new Uint8ClampedArray(m.rgba),
        m.width,
        m.height,
        4,
      )
      const out = await remover!(img)
      const r = Array.isArray(out) ? out[0] : out
      const alpha = new Uint8ClampedArray(r.width * r.height)
      for (let i = 0; i < alpha.length; i++)
        alpha[i] = r.data[i * r.channels + (r.channels - 1)]
      post(
        {
          type: "frame",
          index: m.index,
          width: r.width,
          height: r.height,
          alpha,
        },
        [alpha.buffer],
      )
    }
  } catch (err) {
    post({ type: "error", message: (err as Error)?.message ?? String(err) })
  }
}
