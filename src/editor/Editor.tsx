import { useCallback, useEffect, useRef, useState } from "react"
import { CircleAlert, X } from "lucide-react"
import { useEditor } from "../model/store"
import { Playback } from "../media/playback"
import { useProjectMedia } from "../media/assets"
import { EditorContext, isExtensionContext } from "./context"
import { TopBar } from "./TopBar"
import { Preview } from "./Preview"
import { Timeline } from "./Timeline"
import { Rail } from "./Rail"
import { StylePanel } from "./panels/StylePanel"
import { ZoomPanel } from "./panels/ZoomPanel"
import { CropPanel } from "./panels/CropPanel"
import { AudioPanel } from "./panels/AudioPanel"
import { CameraPanel } from "./panels/CameraPanel"
import { CaptionsPanel } from "./panels/CaptionsPanel"
import { ExportPanel } from "./panels/ExportPanel"
import { RawFilesPanel } from "./panels/RawFilesPanel"
import { HelpPanel } from "./panels/HelpPanel"
import { SegmentPanel } from "./panels/SegmentPanel"
import { ExportDialog } from "./ExportDialog"
import { LibraryDialog } from "./LibraryDialog"
import {
  addCutAt,
  addSegmentAt,
  deleteSelected,
  openAnyFile,
  splitAt,
} from "./actions"
import { useToast, toast } from "./toast"
import { putProject } from "../storage/idb"
import { useExportJob } from "../export/job"
import { cx } from "./ui"

const PANELS = {
  export: ExportPanel,
  zoom: ZoomPanel,
  crop: CropPanel,
  audio: AudioPanel,
  camera: CameraPanel,
  captions: CaptionsPanel,
  raw: RawFilesPanel,
  help: HelpPanel,
  segment: SegmentPanel,
}

const TITLES: Record<keyof typeof PANELS, string> = {
  export: "Export video",
  zoom: "Zoom",
  crop: "Crop",
  audio: "Audio",
  camera: "Camera",
  captions: "Captions",
  raw: "Raw files",
  help: "Help",
  segment: "Segment",
}

export function Editor() {
  const project = useEditor((s) => s.project)
  const panel = useEditor((s) => s.panel)
  const [playback] = useState(() => new Playback())
  const { media, error } = useProjectMedia(project)
  const [library, setLibrary] = useState(false)
  const [dragOver, setDragOver] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  // Style is the resting panel; every other panel floats above it as a card.
  const Overlay = panel === "style" ? null : PANELS[panel]

  useEffect(() => playback.setProject(project), [playback, project])
  useEffect(() => () => playback.dispose(), [playback])

  // Autosave edits to IndexedDB.
  useEffect(() => {
    if (!project) return
    const t = setTimeout(() => putProject(project).catch(() => {}), 600)
    return () => clearTimeout(t)
  }, [project])

  const handleFile = useCallback(async (f: File | undefined) => {
    if (!f) return
    try {
      toast(`Opening ${f.name}…`)
      await openAnyFile(f)
      toast(`Opened ${f.name}`)
    } catch (e) {
      toast((e as Error).message, "error")
    }
  }, [])

  // Keyboard shortcuts.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      if (
        el.closest("input, textarea, select, [contenteditable]") &&
        !(el as HTMLInputElement).type?.match(/range|checkbox/)
      )
        return
      if (useExportJob.getState().status === "running") return
      const st = useEditor.getState()
      const mod = e.metaKey || e.ctrlKey
      if (mod && e.key.toLowerCase() === "z") {
        e.preventDefault()
        if (e.shiftKey) st.redo()
        else st.undo()
      } else if (mod && e.key.toLowerCase() === "y") {
        e.preventDefault()
        st.redo()
      } else if (mod) {
        return
      } else if (e.code === "Space") {
        e.preventDefault()
        playback.toggle()
      } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        if (el.matches("input[type=range]")) return
        e.preventDefault()
        const dir = e.key === "ArrowLeft" ? -1 : 1
        if (e.shiftKey) playback.seek(playback.time + dir)
        else playback.step(dir)
      } else if (e.key === "Delete" || e.key === "Backspace") {
        deleteSelected()
      } else if (e.key === "s") {
        splitAt(playback.time)
      } else if (e.key === "c") {
        addCutAt(playback.time)
      } else if (e.key === "z") {
        addSegmentAt(playback.time)
      } else if (e.key === "Escape") {
        if (st.panel !== "style") st.setPanel("style")
        else st.select([])
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [playback])

  const ctx = {
    playback,
    media,
    isExtension: isExtensionContext(),
    openFile: () => fileRef.current?.click(),
    openLibrary: () => setLibrary(true),
    startExport: () => project && useExportJob.getState().run(project, media),
  }

  return (
    <EditorContext.Provider value={ctx}>
      <div
        className="flex h-full min-h-[640px] flex-col"
        onDragOver={(e) => {
          if (!e.dataTransfer.types.includes("Files")) return
          e.preventDefault()
          setDragOver(true)
        }}
        onDragLeave={(e) => e.currentTarget === e.target && setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDragOver(false)
          handleFile(e.dataTransfer.files[0])
        }}
      >
        <TopBar />
        {project ? (
          <div className="flex min-h-0 flex-1">
            <main className="flex min-w-0 flex-1 flex-col gap-4 p-4 pr-3">
              {error && (
                <div className="flex items-center gap-2 rounded-xl bg-red-50 dark:bg-red-500/10 px-4 py-2.5 text-[13px] text-red-700 dark:text-red-300">
                  <CircleAlert size={16} /> {error}
                </div>
              )}
              <Preview />
              <Timeline />
            </main>
            <div className="py-4 pr-3">
              <Rail />
            </div>
            <aside
              className="relative w-[340px] shrink-0 border-l border-line bg-surface"
              aria-label="Settings"
            >
              <div
                className="scrollbar-thin h-full overflow-y-auto [scrollbar-gutter:stable]"
                inert={!!Overlay}
              >
                <StylePanel />
              </div>
              {Overlay && panel !== "style" && (
                <div
                  className="absolute inset-0 z-20 flex items-start bg-[#aeb3bd]/55 dark:bg-black/55 p-3 backdrop-blur-[3px]"
                  onMouseDown={(e) =>
                    e.target === e.currentTarget && useEditor.getState().setPanel("style")
                  }
                >
                  <div
                    role="dialog"
                    aria-label={TITLES[panel]}
                    className="scrollbar-thin flex max-h-full w-full flex-col overflow-y-auto rounded-[28px] bg-surface shadow-[0_24px_60px_-20px_rgba(15,23,42,0.45)]"
                  >
                    <div className="flex items-center justify-between px-6 pt-6 pb-1">
                      <h2 className="text-[20px] font-bold tracking-tight text-ink">
                        {TITLES[panel]}
                      </h2>
                      <button
                        type="button"
                        aria-label="Close panel"
                        onClick={() => useEditor.getState().setPanel("style")}
                        className="grid h-8 w-8 place-items-center rounded-full bg-fill text-ink-soft hover:text-ink"
                      >
                        <X size={16} />
                      </button>
                    </div>
                    <Overlay />
                  </div>
                </div>
              )}
            </aside>
          </div>
        ) : (
          <div className="grid flex-1 place-items-center text-[14px] text-ink-faint">
            Loading…
          </div>
        )}
        <input
          ref={fileRef}
          type="file"
          accept="video/*,.camzu,.cursorful"
          className="hidden"
          onChange={(e) => {
            handleFile(e.target.files?.[0])
            e.target.value = ""
          }}
        />
        {library && <LibraryDialog onClose={() => setLibrary(false)} />}
        <ExportDialog />
        <Toast />
        {dragOver && (
          <div className="pointer-events-none fixed inset-3 z-40 grid place-items-center rounded-[28px] border-2 border-dashed border-brand bg-subtle/85 text-[18px] font-semibold text-brand-ink">
            Drop a video or .camzu project
          </div>
        )}
      </div>
    </EditorContext.Provider>
  )
}

function Toast() {
  const { message, tone } = useToast()
  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed bottom-6 left-1/2 z-[60] -translate-x-1/2"
    >
      {message && (
        <div
          className={cx(
            "rounded-xl px-4 py-2.5 text-[14px] font-medium shadow-lg",
            tone === "error" ? "bg-red-600 text-white" : "bg-ink text-surface",
          )}
        >
          {message}
        </div>
      )}
    </div>
  )
}
