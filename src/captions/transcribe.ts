import { create } from "zustand"
import type { CaptionWord, Project } from "../model/types"
import type { LoadedMedia } from "../media/assets"
import { useEditor } from "../model/store"
import { ASR_RATE, isSilent, speechAudio, splitPieces } from "./audio"
import { groupSegments, groupWords } from "./group"

export const WHISPER_MODELS = [
  { id: "onnx-community/whisper-tiny_timestamped", label: "Fast", size: "≈ 45 MB" },
  { id: "onnx-community/whisper-base_timestamped", label: "Balanced", size: "≈ 80 MB" },
  { id: "onnx-community/whisper-small_timestamped", label: "Accurate", size: "≈ 250 MB" },
] as const

export const LANGUAGES = [
  { value: "", label: "Auto-detect" },
  { value: "en", label: "English" },
  { value: "id", label: "Indonesian" },
  { value: "ms", label: "Malay" },
  { value: "es", label: "Spanish" },
  { value: "fr", label: "French" },
  { value: "de", label: "German" },
  { value: "pt", label: "Portuguese" },
  { value: "ja", label: "Japanese" },
  { value: "zh", label: "Chinese" },
]

type Status = "idle" | "loading" | "running" | "done" | "error"

interface TranscribeState {
  status: Status
  phase: string
  progress: number
  device: string | null
  error: string | null
  run: (p: Project, media: LoadedMedia, opts: { model: string; language: string }) => Promise<void>
  cancel: () => void
}

let worker: Worker | null = null

const mb = (n: number) => `${(n / 1e6).toFixed(0)} MB`

export const useTranscribe = create<TranscribeState>((set, get) => ({
  status: "idle",
  phase: "",
  progress: 0,
  device: null,
  error: null,

  cancel: () => {
    worker?.terminate()
    worker = null
    set({ status: "idle", phase: "", progress: 0 })
  },

  run: async (p, media, { model, language }) => {
    if (get().status === "loading" || get().status === "running") return
    set({ status: "loading", phase: "Preparing audio", progress: 0, error: null })
    try {
      const audio = await speechAudio(p, media)
      if (!audio) throw new Error("This recording has no audio to transcribe.")
      worker?.terminate()
      const w = new Worker(new URL("./whisper.worker.ts", import.meta.url), { type: "module" })
      worker = w
      const files = new Map<string, { loaded: number; total: number }>()
      let nextId = 0
      const pending = new Map<number, { resolve: (v: any) => void; reject: (e: Error) => void }>()
      let readyResolve: (d: string) => void = () => {}
      let readyReject: (e: Error) => void = () => {}
      const ready = new Promise<string>((res, rej) => ((readyResolve = res), (readyReject = rej)))
      w.onmessage = (e) => {
        const m = e.data
        if (m.type === "download" && m.file) {
          files.set(m.file, { loaded: m.loaded, total: m.total })
          let loaded = 0
          let total = 0
          for (const f of files.values()) ((loaded += f.loaded), (total += f.total))
          if (total > 0) set({ phase: `Downloading model · ${mb(loaded)} of ${mb(total)}`, progress: (loaded / total) * 0.3 })
        } else if (m.type === "ready") readyResolve(m.device)
        else if (m.type === "result") pending.get(m.id)?.resolve(m)
        else if (m.type === "error") {
          const err = new Error(m.message)
          if (m.id !== undefined && pending.has(m.id)) pending.get(m.id)!.reject(err)
          else readyReject(err)
        } else if (m.type === "log") console.info("[captions]", m.message)
      }
      w.onerror = (e) => readyReject(new Error(e.message || "Speech model failed to load"))
      set({ phase: "Loading speech model" })
      w.postMessage({ type: "load", model })
      const device = await ready
      if (worker !== w) return
      set({ status: "running", device, phase: "Transcribing", progress: 0.3 })

      const pieces = splitPieces(audio)
      const words: CaptionWord[] = []
      const segments: { text: string; start: number; end: number }[] = []
      for (let i = 0; i < pieces.length; i++) {
        if (worker !== w) return
        const { start, end } = pieces[i]
        const chunk = audio.slice(start, end)
        const t0 = start / ASR_RATE
        const t1 = end / ASR_RATE
        set({ phase: `Transcribing · ${Math.round(t0)}s of ${Math.round(audio.length / ASR_RATE)}s`, progress: 0.3 + (0.7 * i) / pieces.length })
        if (isSilent(chunk)) continue
        const id = nextId++
        const res = await new Promise<{ kind: "words" | "segments"; chunks: { text: string; timestamp: [number, number | null] }[] }>(
          (resolve, reject) => {
            pending.set(id, { resolve, reject })
            w.postMessage({ type: "run", id, audio: chunk, language: language || undefined }, [chunk.buffer])
          },
        )
        pending.delete(id)
        for (const c of res.chunks) {
          const s = t0 + (c.timestamp[0] ?? 0)
          const e = Math.min(t1, t0 + (c.timestamp[1] ?? (c.timestamp[0] ?? 0) + 0.4))
          if (res.kind === "words") words.push({ text: c.text, start: s, end: Math.max(e, s + 0.05) })
          else segments.push({ text: c.text, start: s, end: Math.max(e, s + 0.3) })
        }
      }
      if (worker !== w) return
      const items = words.length ? groupWords(words) : groupSegments(segments)
      useEditor.getState().edit((q) => ({ ...q, captions: { ...q.captions, items, language: language || undefined } }))
      set({
        status: "done",
        progress: 1,
        phase: items.length ? `${items.length} captions created` : "No speech was detected",
      })
      w.terminate()
      worker = null
    } catch (e) {
      worker?.terminate()
      worker = null
      set({ status: "error", error: (e as Error).message ?? String(e), phase: "" })
    }
  },
}))
