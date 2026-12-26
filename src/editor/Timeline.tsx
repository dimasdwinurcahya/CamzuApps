import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type PointerEvent as RPE,
} from "react"
import { createPortal } from "react-dom"
import {
  Crosshair,
  Maximize2,
  Minus,
  MousePointer2,
  Plus,
  Redo2,
  Scissors,
  SquareSplitHorizontal,
  Trash2,
  Undo2,
  WandSparkles,
  ZoomIn,
} from "lucide-react"
import { useEditor } from "../model/store"
import type { Project } from "../model/types"
import {
  timelineItems,
  updateItem,
  type TimelineItem,
} from "../model/segments"
import { ADD_MENU, KIND_META } from "./segmentKinds"
import { useEditorCtx } from "./context"
import { usePeaks, PEAKS_PER_SEC } from "../media/usePeaks"
import {
  addCameraSegmentAt,
  addCutAt,
  addFxAt,
  addSegmentAt,
  addTrack,
  deleteSelected,
  regenerateAutoZooms,
  splitAt,
} from "./actions"
import { cx, IconButton } from "./ui"
import { cssVar, useTheme } from "./theme"

const GUTTER = 44
const PAD_R = 48
const RULER_H = 30
const AUDIO_H = 52
const TRACK_H = 44
const MIN_LEN = 0.3
const TICK_STEPS = [0.1, 0.25, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600]

type DragKind = "seg" | "cut" | "trim-start" | "trim-end"
type DragMode = "move" | "l" | "r"

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))

function fmtTick(t: number, step: number) {
  const m = Math.floor(t / 60)
  const s = t % 60
  const ss =
    step < 1
      ? s.toFixed(step < 0.5 ? 2 : 1).padStart(step < 0.5 ? 5 : 4, "0")
      : String(Math.round(s)).padStart(2, "0")
  return `${String(m).padStart(2, "0")}:${ss}`
}

export function Timeline() {
  const { playback, media } = useEditorCtx()
  const project = useEditor((s) => s.project)!
  const selected = useEditor((s) => s.selected)
  const pxPerSec = useEditor((s) => s.pxPerSec)
  const past = useEditor((s) => s.past.length)
  const future = useEditor((s) => s.future.length)
  const { setPxPerSec, select, undo, redo, setPanel, setZoomMode } =
    useEditor.getState()
  const scrollRef = useRef<HTMLDivElement>(null)
  const [view, setView] = useState({ left: 0, width: 800 })
  const peaks = usePeaks(media, project.duration, project.sources.micOffset)
  const d = project.duration
  const contentW = GUTTER + d * pxPerSec + PAD_R
  const tracks = project.zoom.tracks
  const bodyH = RULER_H + AUDIO_H + tracks * TRACK_H

  useLayoutEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const ro = new ResizeObserver(() =>
      setView({ left: el.scrollLeft, width: el.clientWidth }),
    )
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const fit = () => {
    const w = scrollRef.current?.clientWidth ?? 800
    if (d > 0) setPxPerSec((w - GUTTER - PAD_R) / d)
  }
  // Fit the whole recording when a project is opened.
  useEffect(() => {
    requestAnimationFrame(fit)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.id])

  const timeAt = (clientX: number) => {
    const el = scrollRef.current!
    const r = el.getBoundingClientRect()
    return clamp((clientX - r.left + el.scrollLeft - GUTTER) / pxPerSec, 0, d)
  }

  // Ctrl/Cmd + wheel zooms the timeline around the pointer.
  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return
      e.preventDefault()
      const r = el.getBoundingClientRect()
      const px = e.clientX - r.left
      const st = useEditor.getState()
      const t = (px + el.scrollLeft - GUTTER) / st.pxPerSec
      const next = clamp(st.pxPerSec * Math.exp(-e.deltaY * 0.004), 4, 400)
      st.setPxPerSec(next)
      requestAnimationFrame(() => (el.scrollLeft = t * next + GUTTER - px))
    }
    el.addEventListener("wheel", onWheel, { passive: false })
    return () => el.removeEventListener("wheel", onWheel)
  }, [])

  const seekDrag = (e: RPE) => {
    if (e.button !== 0) return
    playback.seek(timeAt(e.clientX))
    const move = (ev: PointerEvent) => playback.seek(timeAt(ev.clientX))
    const up = () => {
      window.removeEventListener("pointermove", move)
      window.removeEventListener("pointerup", up)
    }
    window.addEventListener("pointermove", move)
    window.addEventListener("pointerup", up)
  }

  const startDrag = (
    e: RPE,
    kind: DragKind,
    id: string | null,
    mode: DragMode,
  ) => {
    if (e.button !== 0) return
    e.stopPropagation()
    e.preventDefault()
    const st = useEditor.getState()
    const p0 = st.project!
    const x0 = e.clientX
    const y0 = e.clientY
    const shift = e.shiftKey || e.metaKey
    let moved = false
    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - x0
      const dy = ev.clientY - y0
      if (!moved && Math.hypot(dx, dy) < 3) return
      if (!moved) {
        moved = true
        st.beginGesture()
      }
      st.edit(() =>
        applyDrag(
          p0,
          kind,
          id,
          mode,
          dx / pxPerSec,
          dy,
          playback.time,
          pxPerSec,
        ),
      )
    }
    const up = () => {
      window.removeEventListener("pointermove", move)
      window.removeEventListener("pointerup", up)
      if (moved) return st.endGesture()
      if (!id) return
      const cur = useEditor.getState().selected
      select(
        shift
          ? cur.includes(id)
            ? cur.filter((x) => x !== id)
            : [...cur, id]
          : [id],
      )
      if (kind === "seg") {
        const it = timelineItems(useEditor.getState().project!).find((i) => i.id === id)
        if (it?.kind === "zoom") {
          setPanel("zoom")
          setZoomMode("segment")
        } else if (it?.kind === "camera") setPanel("camera")
        else if (it) setPanel("segment")
      }
    }
    window.addEventListener("pointermove", move)
    window.addEventListener("pointerup", up)
  }

  const items = timelineItems(project)
  const segCount = items.length
  const [menu, setMenu] = useState<{ left: number; bottom: number } | null>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const popRef = useRef<HTMLDivElement>(null)
  const toggleMenu = () => {
    if (menu) return setMenu(null)
    const r = menuRef.current!.getBoundingClientRect()
    setMenu({ left: r.left, bottom: window.innerHeight - r.top + 10 })
  }
  useEffect(() => {
    if (!menu) return
    const close = (e: PointerEvent) => {
      const n = e.target as Node
      if (!menuRef.current?.contains(n) && !popRef.current?.contains(n)) setMenu(null)
    }
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setMenu(null)
    window.addEventListener("pointerdown", close)
    window.addEventListener("keydown", esc)
    return () => {
      window.removeEventListener("pointerdown", close)
      window.removeEventListener("keydown", esc)
    }
  }, [menu])
  const addKind = (k: (typeof ADD_MENU)[number]) => {
    setMenu(null)
    const t = playback.time
    if (k === "zoom") return addSegmentAt(t)
    if (k === "trim") return addCutAt(t)
    if (k === "camera") return addCameraSegmentAt(t)
    addFxAt(k, t)
  }
  const zoomLog = Math.log2(pxPerSec)

  return (
    <div className="flex h-[300px] shrink-0 flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
      {/* Toolbar */}
      <div className="flex h-14 min-w-0 shrink-0 items-center gap-1 border-b border-line px-2.5 whitespace-nowrap">
        <div
          ref={menuRef}
          className="relative flex shrink-0 items-center rounded-xl border border-line bg-subtle"
        >
          <button
            type="button"
            aria-haspopup="menu"
            aria-expanded={!!menu}
            onClick={toggleMenu}
            className={cx(
              "flex h-9 items-center gap-1.5 rounded-l-xl pr-3 pl-2.5 text-[14px] font-semibold whitespace-nowrap text-brand-ink hover:bg-brand-soft",
              menu && "bg-brand-soft",
            )}
          >
            <Plus size={16} className="shrink-0" /> Add segment
          </button>
          {menu && createPortal(
            <div
              ref={popRef}
              role="menu"
              style={{ left: menu.left, bottom: menu.bottom }}
              className="fixed z-[60] w-[272px] rounded-2xl border border-line bg-surface p-3 shadow-[0_12px_40px_rgba(15,23,42,0.16)]"
            >
              <p className="px-1 pb-2 text-[13px] font-semibold text-ink-soft">
                Add to timeline
              </p>
              <div className="grid grid-cols-2 gap-1.5">
                {ADD_MENU.map((k) => {
                  const m = KIND_META[k]
                  const Icon = m.icon
                  const disabled = k === "camera" && !project.sources.webcam
                  return (
                    <button
                      key={k}
                      type="button"
                      role="menuitem"
                      disabled={disabled}
                      title={disabled ? "This recording has no camera" : undefined}
                      onClick={() => addKind(k)}
                      className="flex h-10 items-center gap-2.5 rounded-xl bg-fill px-3 text-[14px] font-semibold text-ink hover:bg-fill-hover disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <Icon size={16} className="text-ink-soft" /> {m.label}
                    </button>
                  )
                })}
              </div>
            </div>,
            document.body,
          )}
          <div className="h-5 w-px bg-line" />
          <button
            type="button"
            title="Zoom to fit"
            aria-label="Zoom timeline to fit"
            onClick={fit}
            className="grid h-9 w-9 place-items-center rounded-r-xl text-brand-ink hover:bg-brand-soft"
          >
            <Maximize2 size={15} />
          </button>
        </div>
        <div className="mx-1.5 h-5 w-px bg-line" />
        <IconButton
          title="Split at playhead (S)"
          onClick={() => splitAt(playback.time)}
        >
          <SquareSplitHorizontal size={17} />
        </IconButton>
        <IconButton
          title="Cut 1s at playhead (C)"
          onClick={() => addCutAt(playback.time)}
        >
          <Scissors size={17} />
        </IconButton>
        <IconButton
          title="Delete selected (⌫)"
          disabled={!selected.length}
          onClick={deleteSelected}
        >
          <Trash2 size={17} />
        </IconButton>
        <div className="mx-1.5 h-5 w-px bg-line" />
        <IconButton title="Undo (⌘Z)" disabled={!past} onClick={undo}>
          <Undo2 size={17} />
        </IconButton>
        <IconButton title="Redo (⇧⌘Z)" disabled={!future} onClick={redo}>
          <Redo2 size={17} />
        </IconButton>
        <IconButton
          title={
            project.events.some((e) => e.type === "down")
              ? "Regenerate zooms from clicks"
              : "No click data in this recording"
          }
          disabled={!project.events.some((e) => e.type === "down")}
          onClick={regenerateAutoZooms}
        >
          <WandSparkles size={17} />
        </IconButton>
        <div className="ml-auto flex min-w-0 shrink items-center gap-1 pl-1 text-ink-faint">
          <IconButton
            className="shrink-0"
            title="Zoom out timeline"
            onClick={() => setPxPerSec(pxPerSec / 1.4)}
          >
            <Minus size={15} />
          </IconButton>
          <input
            type="range"
            aria-label="Timeline zoom"
            className="range w-14 min-w-0 shrink lg:w-24 2xl:w-36"
            min={2}
            max={8.6}
            step={0.01}
            value={zoomLog}
            style={{ ["--pct" as string]: `${((zoomLog - 2) / 6.6) * 100}%` }}
            onChange={(e) => setPxPerSec(Math.pow(2, Number(e.target.value)))}
          />
          <IconButton
            className="shrink-0"
            title="Zoom in timeline"
            onClick={() => setPxPerSec(pxPerSec * 1.4)}
          >
            <Plus size={15} />
          </IconButton>
        </div>
      </div>

      {/* Body */}
      <div
        ref={scrollRef}
        className="scrollbar-thin relative min-h-0 flex-1 overflow-x-auto overflow-y-auto [scrollbar-gutter:stable]"
        onScroll={(e) =>
          setView({
            left: e.currentTarget.scrollLeft,
            width: e.currentTarget.clientWidth,
          })
        }
      >
        <div
          className="relative"
          style={{ width: Math.max(contentW, view.width), height: bodyH + 40 }}
        >
          <Ruler
            d={d}
            pxPerSec={pxPerSec}
            view={view}
            onPointerDown={seekDrag}
          />

          {/* Audio row */}
          <div
            className="absolute right-0 left-0 border-b border-line"
            style={{ top: RULER_H, height: AUDIO_H }}
          >
            <Waveform peaks={peaks} d={d} pxPerSec={pxPerSec} view={view} />
            {project.cuts.map((c) => {
              const sel = selected.includes(c.id)
              return (
                <div
                  key={c.id}
                  className={cx(
                    "hatch group absolute top-1.5 bottom-1.5 cursor-grab rounded-md border active:cursor-grabbing",
                    sel
                      ? "border-red-500 ring-2 ring-red-300"
                      : "border-red-300",
                  )}
                  style={{
                    left: GUTTER + c.start * pxPerSec,
                    width: Math.max(4, (c.end - c.start) * pxPerSec),
                  }}
                  onPointerDown={(e) => startDrag(e, "cut", c.id, "move")}
                  title="Cut — this part is removed from playback and export"
                >
                  <Handle
                    side="l"
                    onPointerDown={(e) => startDrag(e, "cut", c.id, "l")}
                    color="bg-red-400"
                  />
                  <Handle
                    side="r"
                    onPointerDown={(e) => startDrag(e, "cut", c.id, "r")}
                    color="bg-red-400"
                  />
                </div>
              )
            })}
          </div>

          {/* Tracks */}
          {Array.from({ length: tracks }, (_, i) => (
            <div
              key={i}
              className="absolute right-0 left-0 border-b border-line"
              style={{ top: RULER_H + AUDIO_H + i * TRACK_H, height: TRACK_H }}
              onPointerDown={(e) => {
                if (e.target !== e.currentTarget) return
                select([])
                seekDrag(e)
              }}
              onDoubleClick={(e) => addSegmentAt(timeAt(e.clientX), i)}
            >
              <span className="pointer-events-none sticky left-0 z-10 grid h-full w-[44px] place-items-center bg-surface/90 font-mono text-[11px] text-ink-faint">
                {String(i + 1).padStart(2, "0")}
              </span>
            </div>
          ))}
          {items.map((s) => (
            <Segment
              key={s.id}
              item={s}
              project={project}
              pxPerSec={pxPerSec}
              selected={selected.includes(s.id)}
              onDrag={(e, mode) => startDrag(e, "seg", s.id, mode)}
            />
          ))}

          {/* Trimmed-away regions */}
          <TrimShade
            from={0}
            to={project.trim.start}
            pxPerSec={pxPerSec}
            height={bodyH - RULER_H}
          />
          <TrimShade
            from={project.trim.end}
            to={d}
            pxPerSec={pxPerSec}
            height={bodyH - RULER_H}
          />
          <TrimHandle
            t={project.trim.start}
            pxPerSec={pxPerSec}
            side="l"
            onPointerDown={(e) => startDrag(e, "trim-start", null, "move")}
          />
          <TrimHandle
            t={project.trim.end}
            pxPerSec={pxPerSec}
            side="r"
            onPointerDown={(e) => startDrag(e, "trim-end", null, "move")}
          />

          <button
            type="button"
            onClick={addTrack}
            disabled={tracks >= 8}
            className="sticky left-[calc(50%-50px)] mt-1 flex h-8 items-center gap-1.5 rounded-lg px-3 text-[13px] text-ink-faint hover:bg-fill hover:text-ink disabled:hidden"
            style={{ position: "absolute", top: bodyH + 4 }}
          >
            <Plus size={14} /> Add track
          </button>

          <Playhead
            pxPerSec={pxPerSec}
            height={bodyH}
            scrollRef={scrollRef}
            onPointerDown={seekDrag}
          />
        </div>
      </div>

      {/* Footer */}
      <div className="flex h-8 min-w-0 shrink-0 items-center gap-3 border-t border-line px-4 text-[12px] whitespace-nowrap text-ink-faint">
        <span className="shrink-0">
          {tracks} tracks · {segCount} segment{segCount === 1 ? "" : "s"}
          {project.cuts.length > 0 &&
            ` · ${project.cuts.length} cut${
              project.cuts.length === 1 ? "" : "s"
            }`}
        </span>
        <span className="ml-auto hidden min-w-0 truncate xl:inline">
          Drag to move · Pull edges to resize · Double-click a track to add · ⇧
          click to multi-select
        </span>
      </div>
    </div>
  )
}

function applyDrag(
  p0: Project,
  kind: DragKind,
  id: string | null,
  mode: DragMode,
  dt: number,
  dy: number,
  playhead: number,
  pps: number,
): Project {
  const d = p0.duration
  if (kind === "trim-start")
    return {
      ...p0,
      trim: {
        ...p0.trim,
        start: clamp(p0.trim.start + dt, 0, p0.trim.end - 0.5),
      },
    }
  if (kind === "trim-end")
    return {
      ...p0,
      trim: {
        ...p0.trim,
        end: clamp(p0.trim.end + dt, p0.trim.start + 0.5, d),
      },
    }
  const snapTol = 6 / pps
  const edges = [
    playhead,
    ...timelineItems(p0)
      .filter((s) => s.id !== id)
      .flatMap((s) => [s.start, s.end]),
  ]
  const snap = (t: number) => {
    let best = t
    let bd = snapTol
    for (const e of edges)
      if (Math.abs(e - t) < bd) (bd = Math.abs(e - t)), (best = e)
    return best
  }
  if (kind === "cut") {
    const c0 = p0.cuts.find((c) => c.id === id)
    if (!c0) return p0
    let { start, end } = c0
    const len = end - start
    if (mode === "move") {
      start = clamp(c0.start + dt, 0, d - len)
      end = start + len
    } else if (mode === "l") start = clamp(snap(c0.start + dt), 0, end - 0.1)
    else end = clamp(snap(c0.end + dt), start + 0.1, d)
    return {
      ...p0,
      cuts: p0.cuts.map((c) => (c.id === id ? { ...c, start, end } : c)),
    }
  }
  const all = timelineItems(p0)
  const s0 = all.find((s) => s.id === id)
  if (!s0) return p0
  const others = (track: number) =>
    all.filter((s) => s.id !== id && s.track === track)
  const bounds = (track: number) => {
    const o = others(track)
    const prevEnd = Math.max(
      0,
      ...o.filter((s) => s.end <= s0.start + 1e-6).map((s) => s.end),
    )
    const nextStart = Math.min(
      d,
      ...o.filter((s) => s.start >= s0.end - 1e-6).map((s) => s.start),
    )
    return { prevEnd, nextStart }
  }
  let { start, end, track } = s0
  const len = s0.end - s0.start
  if (mode === "move") {
    start = clamp(s0.start + dt, 0, d - len)
    const sStart = snap(start)
    const sEnd = snap(start + len)
    if (sStart !== start) start = sStart
    else if (sEnd !== start + len) start = sEnd - len
    start = clamp(start, 0, d - len)
    end = start + len
    const wanted = clamp(
      s0.track + Math.round(dy / TRACK_H),
      0,
      p0.zoom.tracks - 1,
    )
    const free = !others(wanted).some((o) => o.start < end && o.end > start)
    if (free) track = wanted
    else {
      track = s0.track
      if (others(track).some((o) => o.start < end && o.end > start)) {
        const b = bounds(track)
        start = clamp(start, b.prevEnd, Math.max(b.prevEnd, b.nextStart - len))
        end = start + len
      }
    }
  } else if (mode === "l") {
    const b = bounds(track)
    start = clamp(snap(s0.start + dt), b.prevEnd, end - MIN_LEN)
  } else {
    const b = bounds(track)
    end = clamp(snap(s0.end + dt), start + MIN_LEN, b.nextStart)
  }
  return updateItem(p0, s0.id, { start, end, track })
}

function Ruler({
  d,
  pxPerSec,
  view,
  onPointerDown,
}: {
  d: number
  pxPerSec: number
  view: { left: number; width: number }
  onPointerDown: (e: RPE) => void
}) {
  const step = TICK_STEPS.find((s) => s * pxPerSec >= 72) ?? 600
  const minor = step / 5
  const t0 = Math.max(
    0,
    Math.floor((view.left - GUTTER) / pxPerSec / step) * step,
  )
  const t1 = Math.min(d, (view.left + view.width) / pxPerSec + step)
  const majors: number[] = []
  for (let t = t0; t <= t1 + 1e-6; t += step) majors.push(+t.toFixed(4))
  const minors: number[] = []
  for (let t = t0; t <= t1 + 1e-6; t += minor) minors.push(+t.toFixed(4))
  return (
    <div
      className="absolute right-0 left-0 cursor-col-resize border-b border-line select-none"
      style={{ top: 0, height: RULER_H }}
      onPointerDown={onPointerDown}
    >
      {minors.map((t) => (
        <div
          key={"m" + t}
          className="absolute bottom-0 h-1.5 w-px bg-fill-hover"
          style={{ left: GUTTER + t * pxPerSec }}
        />
      ))}
      {majors.map((t) => (
        <div
          key={t}
          className="absolute bottom-0 flex h-full flex-col justify-end"
          style={{ left: GUTTER + t * pxPerSec }}
        >
          <span className="absolute top-1.5 left-1 font-mono text-[10.5px] whitespace-nowrap text-ink-faint">
            {fmtTick(t, step)}
          </span>
          <div className="h-3 w-px bg-line-strong" />
        </div>
      ))}
    </div>
  )
}

function Waveform({
  peaks,
  d,
  pxPerSec,
  view,
}: {
  peaks: Float32Array | null
  d: number
  pxPerSec: number
  view: { left: number; width: number }
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  const theme = useTheme()
  useEffect(() => {
    const c = ref.current
    if (!c) return
    const wave = cssVar("--color-wave")
    const waveSoft = cssVar("--color-wave-soft")
    const dpr = window.devicePixelRatio || 1
    const W = view.width
    const H = AUDIO_H - 2
    c.width = Math.round(W * dpr)
    c.height = Math.round(H * dpr)
    const ctx = c.getContext("2d")!
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, W, H)
    const mid = H / 2
    const x0 = Math.max(GUTTER - view.left, 0)
    const x1 = Math.min(W, GUTTER + d * pxPerSec - view.left)
    ctx.fillStyle = wave
    for (let x = x0; x < x1; x += 3) {
      const t = (x + view.left - GUTTER) / pxPerSec
      let a = 0
      if (peaks) {
        const i0 = Math.floor(t * PEAKS_PER_SEC)
        const i1 = Math.max(
          i0 + 1,
          Math.floor((t + 3 / pxPerSec) * PEAKS_PER_SEC),
        )
        for (let i = i0; i < i1 && i < peaks.length; i++)
          a = Math.max(a, peaks[i])
      }
      if (a < 0.04) {
        ctx.fillStyle = waveSoft
        ctx.fillRect(x, mid - 0.75, 1.5, 1.5)
        ctx.fillStyle = wave
      } else {
        const h = Math.max(2, a * (H - 10))
        ctx.fillStyle = wave
        ctx.beginPath()
        ctx.roundRect(x, mid - h / 2, 2, h, 1)
        ctx.fill()
      }
    }
  }, [peaks, d, pxPerSec, view.left, view.width, theme])
  return (
    <>
      <canvas
        ref={ref}
        className="pointer-events-none absolute top-0"
        style={{ left: view.left, width: view.width, height: AUDIO_H - 2 }}
      />
      <span className="pointer-events-none sticky left-0 z-10 grid h-full w-[44px] place-items-center bg-surface/90 text-[10px] font-semibold tracking-wider text-ink-faint uppercase">
        Audio
      </span>
    </>
  )
}

function Handle({
  side,
  onPointerDown,
  color,
}: {
  side: "l" | "r"
  onPointerDown: (e: RPE) => void
  color: string
}) {
  return (
    <div
      onPointerDown={onPointerDown}
      className={cx(
        "absolute top-0 bottom-0 z-10 flex w-2.5 cursor-ew-resize items-center justify-center",
        side === "l" ? "-left-1" : "-right-1",
      )}
    >
      <div
        className={cx(
          "h-1/2 w-[3px] rounded-full opacity-0 transition-opacity group-hover:opacity-100",
          color,
        )}
      />
    </div>
  )
}

function itemDetail(p: Project, item: TimelineItem): string | null {
  if (item.kind === "zoom") {
    const z = p.zoom.segments.find((s) => s.id === item.id)
    return z ? `${z.depth.toFixed(1)}x` : null
  }
  const fx = p.segments.find((s) => s.id === item.id)
  if (!fx) return null
  if (fx.kind === "speed") return `${fx.rate}x`
  if (fx.kind === "audio") return fx.volume === 0 ? "Mute" : `${Math.round(fx.volume * 100)}%`
  if (fx.kind === "text") return fx.text.split("\n")[0] || null
  return null
}

function Segment({
  item,
  project,
  pxPerSec,
  selected,
  onDrag,
}: {
  item: TimelineItem
  project: Project
  pxPerSec: number
  selected: boolean
  onDrag: (e: RPE, mode: DragMode) => void
}) {
  const w = Math.max(6, (item.end - item.start) * pxPerSec)
  const meta = KIND_META[item.kind]
  const Icon = meta.icon
  const detail = itemDetail(project, item)
  const zoom =
    item.kind === "zoom"
      ? project.zoom.segments.find((s) => s.id === item.id)
      : undefined
  return (
    <div
      className={cx(
        "group absolute z-[5] flex cursor-grab items-center gap-1.5 overflow-hidden rounded-[10px] border px-2.5 text-[12px] font-semibold whitespace-nowrap transition-[background,box-shadow] select-none active:cursor-grabbing",
        selected ? meta.active : meta.idle,
      )}
      style={{
        left: GUTTER + item.start * pxPerSec,
        width: w,
        top: RULER_H + AUDIO_H + item.track * TRACK_H + 5,
        height: TRACK_H - 10,
      }}
      onPointerDown={(e) => onDrag(e, "move")}
      title={`${meta.label}${detail ? ` · ${detail}` : ""} · ${(item.end - item.start).toFixed(2)}s`}
    >
      <Handle side="l" onPointerDown={(e) => onDrag(e, "l")} color={meta.handle} />
      {w > 30 && <Icon size={13} className="shrink-0" />}
      {w > 70 && <span className="truncate">{detail ?? meta.label}</span>}
      {w > 130 && zoom && (
        <span className="flex items-center gap-1 rounded-md bg-surface/60 px-1.5 py-px text-[11px]">
          {zoom.target === "auto" ? (
            <>
              <MousePointer2 size={10} /> Auto
            </>
          ) : (
            <>
              <Crosshair size={10} /> Fixed
            </>
          )}
        </span>
      )}
      <Handle side="r" onPointerDown={(e) => onDrag(e, "r")} color={meta.handle} />
    </div>
  )
}

function TrimShade({
  from,
  to,
  pxPerSec,
  height,
}: {
  from: number
  to: number
  pxPerSec: number
  height: number
}) {
  if (to - from <= 0.001) return null
  return (
    <div
      className="pointer-events-none absolute z-[6] bg-canvas/75 backdrop-grayscale"
      style={{
        left: GUTTER + from * pxPerSec,
        width: (to - from) * pxPerSec,
        top: RULER_H,
        height,
      }}
    />
  )
}

function TrimHandle({
  t,
  pxPerSec,
  side,
  onPointerDown,
}: {
  t: number
  pxPerSec: number
  side: "l" | "r"
  onPointerDown: (e: RPE) => void
}) {
  return (
    <div
      onPointerDown={onPointerDown}
      title={side === "l" ? "Drag to trim the start" : "Drag to trim the end"}
      className="group absolute z-[7] flex w-3 cursor-ew-resize justify-center"
      style={{
        left: GUTTER + t * pxPerSec - (side === "l" ? 0 : 12),
        top: RULER_H + 4,
        height: AUDIO_H - 8,
      }}
    >
      <div
        className={cx(
          "h-full w-[5px] bg-ink/70 group-hover:bg-ink",
          side === "l" ? "rounded-l-md" : "rounded-r-md",
        )}
      />
    </div>
  )
}

function Playhead({
  pxPerSec,
  height,
  scrollRef,
  onPointerDown,
}: {
  pxPerSec: number
  height: number
  scrollRef: React.RefObject<HTMLDivElement | null>
  onPointerDown: (e: RPE) => void
}) {
  const { playback } = useEditorCtx()
  useSyncExternalStore(playback.subscribe, playback.getVersion)
  const x = GUTTER + playback.time * pxPerSec
  // Keep the playhead in view while playing.
  useEffect(() => {
    const el = scrollRef.current
    if (!el || !playback.playing) return
    if (x > el.scrollLeft + el.clientWidth - 40 || x < el.scrollLeft + GUTTER)
      el.scrollLeft = x - GUTTER - 40
  }, [x, playback.playing, scrollRef])
  return (
    <div
      className="pointer-events-none absolute top-0 z-20"
      style={{ left: x, height }}
    >
      <div
        className="pointer-events-auto absolute -top-0 -left-[7px] h-4 w-[15px] cursor-grab rounded-b-[6px] rounded-t-[3px] bg-brand shadow-sm"
        onPointerDown={onPointerDown}
      />
      <div className="absolute top-0 -left-px h-full w-[2px] bg-brand" />
    </div>
  )
}
