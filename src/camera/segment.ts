import { create } from "zustand"
import { setMasks } from "../engine/camMask"
import { cleanMask } from "./maskClean"

const FPS = 8
const SAMPLE_W = 512

interface State {
  status: "idle" | "loading" | "running" | "error"
  phase: string
  progress: number
  error: string | null
  run: (projectId: string, webcamUrl: string) => Promise<void>
  cancel: () => void
}

let worker: Worker | null = null
const mb = (n: number) => `${(n / 1e6).toFixed(0)} MB`

function seek(v: HTMLVideoElement, t: number) {
  return new Promise<void>((res) => {
    const on = () => (v.removeEventListener("seeked", on), res())
    v.addEventListener("seeked", on)
    v.currentTime = t
  })
}

export const useSegment = create<State>((set, get) => ({
  status: "idle",
  phase: "",
  progress: 0,
  error: null,
  cancel: () => {
    worker?.terminate()
    worker = null
    set({ status: "idle", phase: "", progress: 0 })
  },
  run: async (projectId, url) => {
    if (get().status === "loading" || get().status === "running") return
    set({
      status: "loading",
      phase: "Loading background model",
      progress: 0,
      error: null,
    })
    try {
      worker?.terminate()
      const w = new Worker(new URL("./segment.worker.ts", import.meta.url), {
        type: "module",
      })
      worker = w
      const files = new Map<string, { loaded: number; total: number }>()
      let ready: (v: void) => void = () => {}
      let fail: (e: Error) => void = () => {}
      const readyP = new Promise<void>((a, b) => ((ready = a), (fail = b)))
      let pending: ((m: any) => void) | null = null
      w.onmessage = (e) => {
        const m = e.data
        if (m.type === "download" && m.file) {
          files.set(m.file, { loaded: m.loaded, total: m.total })
          let l = 0,
            t = 0
          for (const f of files.values()) (l += f.loaded), (t += f.total)
          if (t > 0) set({ phase: `Downloading model · ${mb(l)} of ${mb(t)}` })
        } else if (m.type === "ready") ready()
        else if (m.type === "frame") pending?.(m)
        else if (m.type === "error") fail(new Error(m.message))
      }
      w.onerror = (e) =>
        fail(new Error(e.message || "Background model failed to load"))
      w.postMessage({ type: "load" })
      await readyP
      if (worker !== w) return

      const v = document.createElement("video")
      v.muted = true
      v.preload = "auto"
      v.src = url
      await new Promise<void>((res, rej) => {
        v.onloadedmetadata = () => res()
        v.onerror = () => rej(new Error("Could not read the webcam recording."))
      })
      if (!isFinite(v.duration)) {
        v.currentTime = 1e7
        await new Promise((r) =>
          v.addEventListener("seeked", r, { once: true }),
        )
      }
      const dur = v.duration
      const n = Math.max(1, Math.floor(dur * FPS) + 1)
      const cw = SAMPLE_W
      const ch = Math.round((SAMPLE_W * v.videoHeight) / v.videoWidth)
      const grab = document.createElement("canvas")
      grab.width = cw
      grab.height = ch
      const gctx = grab.getContext("2d", { willReadFrequently: true })!
      const canvases: HTMLCanvasElement[] = []
      let prevAlpha: Uint8ClampedArray | null = null
      set({
        status: "running",
        phase: "Separating person from background",
        progress: 0,
      })
      for (let i = 0; i < n; i++) {
        if (worker !== w) return
        await seek(v, Math.min(dur, i / FPS))
        gctx.drawImage(v, 0, 0, cw, ch)
        const rgba = gctx.getImageData(0, 0, cw, ch).data
        const res = await new Promise<any>((resolve) => {
          pending = resolve
          w.postMessage(
            {
              type: "frame",
              index: i,
              width: cw,
              height: ch,
              rgba: rgba.buffer,
            },
            [rgba.buffer],
          )
        })
        const c = document.createElement("canvas")
        c.width = res.width
        c.height = res.height
        const img = new ImageData(res.width, res.height)
        const alpha = cleanMask(res.alpha, res.width, res.height, prevAlpha)
        prevAlpha = alpha
        for (let k = 0; k < alpha.length; k++) img.data[k * 4 + 3] = alpha[k]
        c.getContext("2d")!.putImageData(img, 0, 0)
        canvases.push(c)
        set({ progress: (i + 1) / n })
      }
      w.terminate()
      worker = null
      setMasks(projectId, { fps: FPS, canvases })
      set({ status: "idle", phase: "", progress: 1 })
    } catch (e) {
      worker?.terminate()
      worker = null
      set({ status: "error", error: (e as Error).message ?? String(e) })
    }
  },
}))
