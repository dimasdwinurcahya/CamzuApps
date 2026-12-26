import { create } from "zustand"
import type { Project } from "../model/types"
import type { LoadedMedia } from "../media/assets"
import {
  exportGif,
  exportVideo,
  isCancelled,
  type ExportResult,
} from "./exporter"
import { downloadBlob, safeFilename } from "../storage/projectFile"
import { makePublic, uploadResumable, viewLink } from "../cloud/drive"
import { AuthCancelled, getToken } from "../cloud/googleAuth"
import { editSection, useEditor } from "../model/store"
import type { DriveShare } from "../model/types"

export type ExportTarget = "download" | "drive"

const mb = (n: number) => (n / 1e6).toFixed(1)

interface JobState {
  status: "idle" | "running" | "done" | "error"
  phase: string
  progress: number
  startedAt: number
  result: ExportResult & { url: string } | null
  error: string | null
  controller: AbortController | null
  target: ExportTarget
  share: DriveShare | null
  /** Rendered file kept so a failed upload can be retried without re-rendering. */
  pendingUpload: ExportResult | null
  run: (p: Project, media: LoadedMedia, target?: ExportTarget) => Promise<void>
  retryUpload: () => Promise<void>
  cancel: () => void
  dismiss: () => void
}

export const useExportJob = create<JobState>((set, get) => ({
  status: "idle",
  phase: "",
  progress: 0,
  startedAt: 0,
  result: null,
  error: null,
  controller: null,
  target: "download",
  share: null,
  pendingUpload: null,
  run: async (p, media, target = "download") => {
    if (get().status === "running") return
    get().dismiss()
    const controller = new AbortController()
    set({
      status: "running",
      phase: "Starting",
      progress: 0,
      controller,
      error: null,
      target,
      share: null,
      startedAt: performance.now(),
    })
    const project = { ...p, name: safeFilename(p.name) }
    const drive = target === "drive"
    try {
      // Sign in first, while we still have the click's user activation
      // (otherwise the browser blocks the Google popup).
      if (drive) {
        set({ phase: "Signing in to Google" })
        await getToken(true)
      }
      const fn = p.export.format === "gif" ? exportGif : exportVideo
      const res = await fn(
        project,
        media,
        ({ phase, progress }) =>
          set({ phase, progress: drive ? progress * 0.7 : progress }),
        controller.signal,
      )
      if (drive) {
        set({ pendingUpload: res })
        await upload(res, controller)
        return
      }
      const url = URL.createObjectURL(res.blob)
      set({
        status: "done",
        result: { ...res, url },
        progress: 1,
        controller: null,
      })
      downloadBlob(res.blob, res.filename)
    } catch (e) {
      if (isCancelled(e) || (e as Error)?.name === "AbortError")
        set({ status: "idle", controller: null })
      else if (e instanceof AuthCancelled)
        set({ status: "error", error: e.message, controller: null })
      else
        set({
          status: "error",
          error: (e as Error).message ?? String(e),
          controller: null,
        })
    }
  },
  retryUpload: async () => {
    const res = get().pendingUpload
    if (!res || get().status === "running") return
    const controller = new AbortController()
    set({ status: "running", error: null, controller, startedAt: performance.now() })
    try {
      await upload(res, controller)
    } catch (e) {
      if ((e as Error)?.name === "AbortError") set({ status: "error", error: "Upload cancelled.", controller: null })
      else set({ status: "error", error: (e as Error).message ?? String(e), controller: null })
    }
  },
  cancel: () => get().controller?.abort(),
  dismiss: () => {
    const r = get().result
    if (r) URL.revokeObjectURL(r.url)
    set({
      status: "idle",
      result: null,
      error: null,
      progress: 0,
      phase: "",
      share: null,
      pendingUpload: null,
    })
  },
}))

/** Upload a rendered file to Drive, make it link-viewable and record the share. */
async function upload(res: ExportResult, controller: AbortController) {
  const set = useExportJob.setState
  const id = await uploadResumable(
    res.blob,
    res.filename,
    (sent, total) =>
      set({
        phase: `Uploading to Google Drive · ${mb(sent)} of ${mb(total)} MB`,
        progress: 0.7 + 0.28 * (total ? sent / total : 1),
      }),
    controller.signal,
  )
  set({ phase: "Creating share link", progress: 0.99 })
  const isPublic = await makePublic(id).catch(() => false)
  const share: DriveShare = {
    fileId: id,
    url: viewLink(id),
    name: res.filename,
    createdAt: Date.now(),
    public: isPublic,
  }
  if (useEditor.getState().project)
    editSection("shares", (list) => [share, ...(list ?? [])])
  navigator.clipboard?.writeText(share.url).catch(() => {})
  const url = URL.createObjectURL(res.blob)
  set({
    status: "done",
    share,
    pendingUpload: null,
    result: { ...res, url },
    progress: 1,
    controller: null,
  })
}
