import { useEffect, useState } from "react"
import { Clapperboard, Play, Sparkles, Trash2, X } from "lucide-react"
import type { Project } from "../model/types"
import { formatTime } from "../model/timeline"
import {
  deleteProjectAndMedia,
  deleteRecordingAndMedia,
  listProjects,
  listRecordings,
  storageEstimate,
  type RecordingMeta,
} from "../storage/idb"
import { openDemo, openRecording, openStoredProject } from "./actions"
import { toast } from "./toast"
import { useEditor } from "../model/store"

type Item = { kind: "project"; p: Project } | {
  kind: "recording"
  r: RecordingMeta
}

export function LibraryDialog({ onClose }: { onClose: () => void }) {
  const [items, setItems] = useState<Item[] | null>(null)
  const [usage, setUsage] = useState<{ usage: number; quota: number } | null>(
    null,
  )
  const current = useEditor((s) => s.project?.id)

  const refresh = async () => {
    const [projects, recordings] = await Promise.all([
      listProjects(),
      listRecordings(),
    ])
    const ids = new Set(projects.map((p) => p.id))
    const list: Item[] = [
      ...projects
        .filter((p) => !p.id.startsWith("demo"))
        .map((p) => ({ kind: "project" as const, p })),
      ...recordings
        .filter((r) => !ids.has(r.id))
        .map((r) => ({ kind: "recording" as const, r })),
    ]
    list.sort((a, b) => date(b) - date(a))
    setItems(list)
    setUsage(await storageEstimate())
  }
  useEffect(() => {
    refresh().catch((e) => toast(String(e), "error"))
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose()
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [onClose])

  const open = async (it: Item) => {
    try {
      if (it.kind === "project") await openStoredProject(it.p)
      else await openRecording(it.r.id)
      onClose()
    } catch (e) {
      toast((e as Error).message, "error")
    }
  }

  const remove = async (it: Item) => {
    const id = it.kind === "project" ? it.p.id : it.r.id
    if (id === current)
      return toast("Close this project before deleting it.", "error")
    if (!confirm("Delete permanently from this browser?")) return
    if (it.kind === "project") await deleteProjectAndMedia(it.p)
    else await deleteRecordingAndMedia(it.r)
    refresh()
  }

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-[#0b0d12]/40 p-6 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Load a recording"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="flex max-h-[80vh] w-full max-w-[620px] flex-col rounded-[28px] bg-surface shadow-[0_30px_80px_-20px_rgba(15,23,42,0.45)]">
        <div className="flex items-center justify-between px-7 pt-7 pb-4">
          <div>
            <h2 className="text-[22px] font-bold tracking-tight">
              Load a recording
            </h2>
            <p className="text-[13px] text-ink-soft">
              Stored privately in this browser.
            </p>
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="grid h-9 w-9 place-items-center rounded-full bg-fill text-ink-soft hover:text-ink"
          >
            <X size={17} />
          </button>
        </div>
        <div className="scrollbar-thin flex min-h-0 flex-col gap-2 overflow-y-auto px-7 pb-4">
          <button
            type="button"
            onClick={async () => {
              await openDemo()
              onClose()
            }}
            className="flex items-center gap-3 rounded-2xl border border-line bg-subtle p-3 text-left hover:bg-brand-soft"
          >
            <div className="grid h-11 w-16 place-items-center rounded-lg bg-[linear-gradient(135deg,#c026d3,#f97316)] text-white">
              <Sparkles size={16} />
            </div>
            <div className="flex-1">
              <p className="text-[14px] font-semibold">Demo project</p>
              <p className="text-xs text-ink-soft">
                A synthetic walkthrough with clicks and auto zooms
              </p>
            </div>
          </button>
          {items === null && (
            <p className="py-8 text-center text-[13px] text-ink-faint">
              Loading…
            </p>
          )}
          {items?.length === 0 && (
            <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-line py-10 text-center">
              <Clapperboard size={22} className="text-ink-faint" />
              <p className="text-[14px] font-semibold">No recordings yet</p>
              <p className="max-w-xs text-[13px] text-ink-soft">
                Record with the Chrome extension, or use “Open a file” to import
                a video.
              </p>
            </div>
          )}
          {items?.map((it) => {
            const id = it.kind === "project" ? it.p.id : it.r.id
            const name = it.kind === "project" ? it.p.name : it.r.name
            const dur = it.kind === "project" ? it.p.duration : it.r.duration
            const isCurrent = id === current
            return (
              <div
                key={id}
                className="group flex items-center gap-3 rounded-2xl border border-line p-3 hover:bg-canvas"
              >
                <button
                  type="button"
                  onClick={() => open(it)}
                  className="flex min-w-0 flex-1 items-center gap-3 text-left"
                >
                  <div className="grid h-11 w-16 shrink-0 place-items-center rounded-lg bg-ink text-surface">
                    <Play size={15} fill="currentColor" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-[14px] font-semibold">
                      {name}{" "}
                      {isCurrent && (
                        <span className="ml-1 text-xs font-medium text-brand-ink">
                          · open
                        </span>
                      )}
                    </p>
                    <p className="text-xs text-ink-soft">
                      {new Date(date(it)).toLocaleString()} ·{" "}
                      {formatTime(dur, false)}
                      {it.kind === "recording" && " · new recording"}
                    </p>
                  </div>
                </button>
                <button
                  type="button"
                  aria-label={`Delete ${name}`}
                  onClick={() => remove(it)}
                  className="grid h-8 w-8 place-items-center rounded-lg text-ink-faint opacity-0 group-hover:opacity-100 hover:bg-red-50 dark:hover:bg-red-500/15 hover:text-red-500 focus:opacity-100"
                >
                  <Trash2 size={15} />
                </button>
              </div>
            )
          })}
        </div>
        {usage && usage.quota > 0 && (
          <div className="border-t border-line px-7 py-4 text-xs text-ink-faint">
            Using {(usage.usage / 1e6).toFixed(0)} MB of{" "}
            {(usage.quota / 1e9).toFixed(1)} GB available browser storage
            {usage.usage / usage.quota > 0.8 && (
              <span className="ml-1 font-semibold text-amber-600">
                — running low, delete old recordings
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

const date = (it: Item) =>
  it.kind === "project" ? it.p.updatedAt : it.r.createdAt
