import { useEffect, useRef, useState, useSyncExternalStore } from "react"
import { Plus, Trash2, Webcam } from "lucide-react"
import { hasMasks, subscribeMasks } from "../../engine/camMask"
import { useSegment } from "../../camera/segment"
import { addCameraSegmentAt } from "../actions"
import { formatTime } from "../../model/timeline"
import { useEditorCtx } from "../context"
import { editSection, useEditor } from "../../model/store"
import type { CameraLayout, CameraSettings } from "../../model/types"
import {
  cx,
  EmptyNote,
  Row,
  Section,
  Segmented,
  Select,
  Slider,
  Toggle,
} from "../ui"

const LAYOUTS: { value: CameraLayout; label: string }[] = [
  { value: "bubble", label: "Bubble over screen" },
  { value: "split-right", label: "Screen left, camera right" },
  { value: "split-left", label: "Camera left, screen right" },
]

function LayoutIcon({ kind, active }: { kind: CameraLayout; active: boolean }) {
  const dark = active ? "#4b5563" : "#b9bec9"
  const light = active ? "#6b7280" : "#c9cdd6"
  return (
    <svg width="40" height="26" viewBox="0 0 40 26" aria-hidden>
      {kind === "bubble" ? (
        <>
          <rect x="1" y="1" width="38" height="24" rx="4" fill={dark} />
          <circle cx="31" cy="18" r="4" fill={active ? "#d1d5db" : "#9ca3af"} />
        </>
      ) : kind === "split-right" ? (
        <>
          <rect x="1" y="3" width="25" height="20" rx="3" fill={light} />
          <rect x="29" y="3" width="10" height="20" rx="3" fill={dark} />
        </>
      ) : (
        <>
          <rect x="1" y="3" width="10" height="20" rx="3" fill={dark} />
          <rect x="14" y="3" width="25" height="20" rx="3" fill={light} />
        </>
      )}
    </svg>
  )
}

function LayoutPicker({
  label,
  value,
  onChange,
}: {
  label: string
  value: CameraLayout
  onChange: (v: CameraLayout) => void
}) {
  return (
    <Row label={label}>
      <div className="flex gap-1.5" role="radiogroup" aria-label={label}>
        {LAYOUTS.map((l) => (
          <button
            key={l.value}
            type="button"
            role="radio"
            aria-checked={value === l.value}
            aria-label={l.label}
            title={l.label}
            onClick={() => onChange(l.value)}
            className={cx(
              "grid h-10 w-[52px] place-items-center rounded-xl",
              value === l.value
                ? "bg-brand-soft ring-1 ring-brand"
                : "bg-fill hover:bg-fill-hover",
            )}
          >
            <LayoutIcon kind={l.value} active={value === l.value} />
          </button>
        ))}
      </div>
    </Row>
  )
}

type Crop = CameraSettings["crop"]
const MIN_CROP = 0.15

/** Draggable crop box over a still of the webcam recording. */
function CropEditor({
  url,
  crop,
  onChange,
}: {
  url: string
  crop: Crop
  onChange: (c: Crop) => void
}) {
  const box = useRef<HTMLDivElement>(null)
  const video = useRef<HTMLVideoElement>(null)
  const ratio = useRef(16 / 9)
  useEffect(() => {
    const v = video.current
    if (!v) return
    const onMeta = () => {
      ratio.current = v.videoWidth / v.videoHeight || 16 / 9
      if (box.current) box.current.style.aspectRatio = String(ratio.current)
      v.currentTime = Math.min(1, (v.duration || 1) / 2)
    }
    v.addEventListener("loadedmetadata", onMeta)
    if (v.readyState >= 1) onMeta()
    return () => v.removeEventListener("loadedmetadata", onMeta)
  }, [url])

  const drag =
    (mode: "move" | "tl" | "tr" | "bl" | "br") => (e: React.PointerEvent) => {
      e.preventDefault()
      e.stopPropagation()
      const el = box.current!
      const r = el.getBoundingClientRect()
      const start = { ...crop }
      const x0 = e.clientX
      const y0 = e.clientY
      const move = (ev: PointerEvent) => {
        const dx = (ev.clientX - x0) / r.width
        const dy = (ev.clientY - y0) / r.height
        let { x, y, w, h } = start
        if (mode === "move") {
          x = Math.min(1 - w, Math.max(0, x + dx))
          y = Math.min(1 - h, Math.max(0, y + dy))
        } else {
          // Keep the box's pixel aspect by resizing along the x axis.
          const right = start.x + start.w
          const bottom = start.y + start.h
          const px = mode === "tl" || mode === "bl" ? -dx : dx
          let nw = Math.max(MIN_CROP, start.w + px)
          const maxW = Math.min(
            mode === "tl" || mode === "bl" ? right : 1 - start.x,
            (mode === "tl" || mode === "tr" ? bottom : 1 - start.y) *
              (start.w / start.h),
          )
          nw = Math.min(nw, maxW)
          w = nw
          h = (nw / start.w) * start.h
          x = mode === "tl" || mode === "bl" ? right - w : start.x
          y = mode === "tl" || mode === "tr" ? bottom - h : start.y
        }
        onChange({ x, y, w, h })
      }
      const up = () => {
        window.removeEventListener("pointermove", move)
        window.removeEventListener("pointerup", up)
      }
      window.addEventListener("pointermove", move)
      window.addEventListener("pointerup", up)
    }

  const handle = (pos: "tl" | "tr" | "bl" | "br") => (
    <span
      key={pos}
      onPointerDown={drag(pos)}
      className={cx(
        "absolute h-3.5 w-3.5 rounded-[3px] border-2 border-brand bg-brand",
        pos[0] === "t" ? "-top-[7px]" : "-bottom-[7px]",
        pos[1] === "l" ? "-left-[7px]" : "-right-[7px]",
        pos === "tl" || pos === "br"
          ? "cursor-nwse-resize"
          : "cursor-nesw-resize",
      )}
    />
  )

  return (
    <div
      ref={box}
      className="relative w-full select-none overflow-hidden rounded-lg bg-black"
      style={{ aspectRatio: "16 / 9", touchAction: "none" }}
    >
      <video
        ref={video}
        src={url}
        muted
        playsInline
        preload="auto"
        className="pointer-events-none absolute inset-0 h-full w-full"
      />
      <div
        className="absolute cursor-move border-2 border-brand"
        style={{
          left: `${crop.x * 100}%`,
          top: `${crop.y * 100}%`,
          width: `${crop.w * 100}%`,
          height: `${crop.h * 100}%`,
          boxShadow: "0 0 0 9999px rgba(0,0,0,0.55)",
        }}
        onPointerDown={drag("move")}
      >
        {handle("tl")}
        {handle("tr")}
        {handle("bl")}
        {handle("br")}
      </div>
    </div>
  )
}

export function CameraPanel() {
  const { media, playback } = useEditorCtx()
  const p = useEditor((s) => s.project)!
  const [mode, setMode] = useState<"segment" | "global">("global")
  const [selId, setSelId] = useState<string | null>(null)
  const seg =
    mode === "segment"
      ? p.camera.segments.find((x) => x.id === selId)
      : undefined
  const c: CameraSettings = seg ? { ...p.camera, ...seg.overrides } : p.camera
  const set = (patch: Partial<Omit<CameraSettings, "segments">>) =>
    editSection("camera", (x) =>
      seg
        ? {
            ...x,
            segments: x.segments.map((g) =>
              g.id === seg.id
                ? { ...g, overrides: { ...g.overrides, ...patch } }
                : g,
            ),
          }
        : { ...x, ...patch },
    )
  const patchSeg = (
    id: string,
    patch: Partial<{ start: number; end: number }>,
  ) =>
    editSection("camera", (x) => ({
      ...x,
      segments: x.segments.map((g) => (g.id === id ? { ...g, ...patch } : g)),
    }))
  const addSeg = () => {
    const id = addCameraSegmentAt(playback.time)
    if (id) setSelId(id)
  }
  // Selecting a camera segment on the timeline opens it here.
  const storeSel = useEditor((s) => s.selected)
  useEffect(() => {
    const hit = p.camera.segments.find((g) => storeSel.includes(g.id))
    if (hit) {
      setMode("segment")
      setSelId(hit.id)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storeSel])
  const delSeg = (id: string) => {
    editSection("camera", (x) => ({
      ...x,
      segments: x.segments.filter((g) => g.id !== id),
    }))
    if (selId === id) setSelId(null)
  }
  const masksReady = useSyncExternalStore(subscribeMasks, () => hasMasks(p.id))
  const seg$ = useSegment()
  if (!p.sources.webcam) {
    return (
      <div className="p-6">
        <EmptyNote
          icon={<Webcam size={18} />}
          title="No camera in this recording"
        >
          Turn on <b>Camera</b> in the extension popup before recording to add a
          webcam bubble.
        </EmptyNote>
      </div>
    )
  }
  return (
    <>
      <Section title="Camera">
        <Segmented
          value={mode}
          onChange={setMode}
          options={[
            { value: "segment", label: "Segment" },
            { value: "global", label: "Global" },
          ]}
        />
        {mode === "segment" && (
          <div className="space-y-2">
            {p.camera.segments.length === 0 && (
              <p className="text-xs leading-relaxed text-ink-faint">
                A segment changes the camera only for a time range. Add one at
                the playhead, then adjust the options below.
              </p>
            )}
            {p.camera.segments.map((g) => (
              <div
                key={g.id}
                className={cx(
                  "flex items-center gap-2 rounded-xl border px-2 py-1.5",
                  g.id === selId
                    ? "border-brand bg-brand-soft"
                    : "border-line bg-surface",
                )}
              >
                <button
                  type="button"
                  onClick={() => setSelId(g.id)}
                  className="flex-1 text-left font-mono text-xs text-ink"
                  aria-pressed={g.id === selId}
                >
                  {formatTime(g.start)} → {formatTime(g.end)}
                </button>
                <input
                  aria-label="Segment start (seconds)"
                  type="number"
                  step={0.1}
                  min={0}
                  value={Number(g.start.toFixed(2))}
                  onChange={(e) =>
                    patchSeg(g.id, {
                      start: Math.max(
                        0,
                        Math.min(+e.target.value, g.end - 0.1),
                      ),
                    })
                  }
                  className="h-7 w-16 rounded-md bg-fill px-1.5 text-xs"
                />
                <input
                  aria-label="Segment end (seconds)"
                  type="number"
                  step={0.1}
                  value={Number(g.end.toFixed(2))}
                  onChange={(e) =>
                    patchSeg(g.id, {
                      end: Math.min(
                        p.duration,
                        Math.max(+e.target.value, g.start + 0.1),
                      ),
                    })
                  }
                  className="h-7 w-16 rounded-md bg-fill px-1.5 text-xs"
                />
                <button
                  type="button"
                  aria-label="Delete segment"
                  onClick={() => delSeg(g.id)}
                  className="grid h-7 w-7 place-items-center rounded-md text-ink-faint hover:bg-fill hover:text-ink"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
            <button
              type="button"
              onClick={addSeg}
              className="flex h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-line text-sm font-semibold text-ink-soft hover:bg-fill"
            >
              <Plus size={15} /> Add segment at playhead
            </button>
          </div>
        )}
        {mode === "segment" && !seg && p.camera.segments.length > 0 && (
          <p className="text-xs text-ink-faint">Select a segment to edit it.</p>
        )}
      </Section>
      {mode === "segment" && !seg ? null : (
        <>
          <Section title={seg ? "Segment settings" : "Global settings"}>
            <Toggle
              label="Show camera"
              checked={c.show}
              onChange={(show) => set({ show })}
            />
            <LayoutPicker
              label="Resting layout"
              value={c.restingLayout}
              onChange={(restingLayout) => set({ restingLayout })}
            />
            <LayoutPicker
              label="Zoomed layout"
              value={c.zoomedLayout}
              onChange={(zoomedLayout) => set({ zoomedLayout })}
            />
            <Row label="Cam background">
              <div
                className="flex gap-1.5"
                role="radiogroup"
                aria-label="Cam background"
              >
                {([
                  ["original", "Keep background"],
                  ["blur", "Blur background"],
                  ["remove", "Remove background"],
                ] as const).map(([v, label]) => (
                  <button
                    key={v}
                    type="button"
                    role="radio"
                    aria-checked={c.background === v}
                    aria-label={label}
                    title={label}
                    onClick={() => set({ background: v })}
                    className={cx(
                      "grid h-10 w-[52px] place-items-center rounded-xl",
                      c.background === v
                        ? "bg-brand-soft ring-1 ring-brand"
                        : "bg-fill hover:bg-fill-hover",
                    )}
                  >
                    <svg width="34" height="24" viewBox="0 0 34 24" aria-hidden>
                      <rect
                        x="1"
                        y="1"
                        width="32"
                        height="22"
                        rx="4"
                        fill={v === "remove" ? "none" : "#c9cdd6"}
                        stroke={v === "remove" ? "#a3aab8" : "none"}
                        strokeDasharray="3 2"
                      />
                      {v === "blur" && (
                        <rect
                          x="4"
                          y="4"
                          width="10"
                          height="5"
                          rx="2"
                          fill="#aab0bd"
                          opacity=".7"
                        />
                      )}
                      {v === "original" && (
                        <rect
                          x="4"
                          y="4"
                          width="10"
                          height="5"
                          rx="2"
                          fill="#9ca3af"
                        />
                      )}
                      <circle cx="17" cy="10" r="3.5" fill="#6b7280" />
                      <path d="M9 23c0-5 3.5-8 8-8s8 3 8 8z" fill="#6b7280" />
                    </svg>
                  </button>
                ))}
              </div>
            </Row>
            {c.background !== "original" && (
              <div className="space-y-2 rounded-xl bg-fill p-3">
                {masksReady ? (
                  <p className="text-xs text-ink-soft">
                    Background analysis ready for this recording.
                  </p>
                ) : seg$.status === "loading" || seg$.status === "running" ? (
                  <>
                    <p className="text-xs text-ink-soft">{seg$.phase}</p>
                    <div className="h-1.5 overflow-hidden rounded-full bg-surface">
                      <div
                        className="h-full bg-brand"
                        style={{ width: `${Math.round(seg$.progress * 100)}%` }}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={seg$.cancel}
                      className="text-xs font-semibold text-ink-soft underline"
                    >
                      Cancel
                    </button>
                  </>
                ) : (
                  <>
                    <p className="text-xs leading-relaxed text-ink-soft">
                      Separating you from the background runs a small model
                      locally (one-time download, no upload). Analyze once per
                      recording.
                    </p>
                    {seg$.error && (
                      <p className="text-xs text-red-600">{seg$.error}</p>
                    )}
                    <button
                      type="button"
                      disabled={!media.webcamUrl}
                      onClick={() =>
                        media.webcamUrl && seg$.run(p.id, media.webcamUrl)
                      }
                      className="h-9 rounded-xl bg-brand px-3 text-sm font-semibold text-on-brand hover:brightness-95 disabled:opacity-50"
                    >
                      Analyze background
                    </button>
                  </>
                )}
              </div>
            )}
            {c.background === "blur" && (
              <Row label="Cam blur">
                <Select
                  ariaLabel="Camera blur"
                  className="w-32"
                  value={c.blur}
                  onChange={(blur) => set({ blur })}
                  options={[
                    { value: "light", label: "Light" },
                    { value: "moderate", label: "Moderate" },
                    { value: "strong", label: "Strong" },
                  ]}
                />
              </Row>
            )}
            <Row label="Cam size">
              <Select
                ariaLabel="Camera size"
                className="w-28"
                value={c.size}
                onChange={(size) => set({ size })}
                options={[
                  { value: "small", label: "Small" },
                  { value: "medium", label: "Medium" },
                  { value: "large", label: "Large" },
                ]}
              />
            </Row>
            <Row label="Cam position">
              <div
                className="grid grid-cols-3 gap-1 rounded-xl bg-fill p-2"
                role="radiogroup"
                aria-label="Camera position"
              >
                {Array.from({ length: 9 }, (_, i) => (
                  <button
                    key={i}
                    type="button"
                    role="radio"
                    aria-checked={c.position === i}
                    aria-label={`Position ${i + 1}`}
                    onClick={() => set({ position: i })}
                    className="grid h-6 w-6 place-items-center rounded-md hover:bg-surface"
                  >
                    <span
                      className={cx(
                        "rounded-full transition-all",
                        c.position === i
                          ? "h-3 w-3 bg-brand"
                          : "h-2 w-2 bg-line-strong",
                      )}
                    />
                  </button>
                ))}
              </div>
            </Row>
            <Row label="Cam edges">
              <div className="flex gap-1.5">
                {(["square", "rounded", "circle"] as const).map((e) => (
                  <button
                    key={e}
                    type="button"
                    aria-label={e}
                    aria-pressed={c.edges === e}
                    onClick={() => set({ edges: e })}
                    className={cx(
                      "grid h-10 w-10 place-items-center rounded-xl",
                      c.edges === e
                        ? "bg-brand-soft ring-1 ring-brand"
                        : "bg-fill hover:bg-fill-hover",
                    )}
                  >
                    <span
                      className={cx(
                        "h-5 w-5",
                        c.edges === e ? "bg-brand" : "bg-line-strong",
                      )}
                      style={{
                        borderRadius:
                          e === "square" ? 2 : e === "rounded" ? 6 : 999,
                      }}
                    />
                  </button>
                ))}
              </div>
            </Row>
            <Row label="Cam aspect ratio">
              <Select
                ariaLabel="Camera aspect ratio"
                className="w-32"
                value={c.edges === "circle" ? "square" : c.aspect}
                onChange={(aspect) => set({ aspect })}
                options={[
                  { value: "flexible", label: "Flexible" },
                  { value: "square", label: "Square" },
                  { value: "landscape", label: "Landscape" },
                  { value: "portrait", label: "Portrait" },
                ]}
              />
            </Row>
            {media.webcamUrl && (
              <div className="space-y-2">
                <div className="text-[15px] text-ink-soft">Cam crop</div>
                <CropEditor
                  url={media.webcamUrl}
                  crop={c.crop}
                  onChange={(crop) => set({ crop })}
                />
                <button
                  type="button"
                  onClick={() => set({ crop: { x: 0, y: 0, w: 1, h: 1 } })}
                  className="h-9 rounded-xl border border-line bg-surface px-3 text-sm font-semibold text-ink hover:bg-fill"
                >
                  Reset crop
                </button>
              </div>
            )}
            <Toggle
              label="Shrink on zoom"
              hint="Bubble gets smaller while zoomed in"
              checked={c.shrinkOnZoom !== false}
              onChange={(shrinkOnZoom) => set({ shrinkOnZoom })}
            />
            <Toggle
              label="Flip camera"
              checked={c.flip}
              onChange={(flip) => set({ flip })}
            />
            <Toggle
              label="Cam shadow"
              checked={c.shadow}
              onChange={(shadow) => set({ shadow })}
            />
            <Toggle
              label="Cam border"
              checked={c.border}
              onChange={(border) => set({ border })}
            />
          </Section>
          <Section title="Cam delay">
            <Slider
              ariaLabel="Camera delay"
              value={c.delay}
              min={-5}
              max={5}
              step={0.05}
              onChange={(delay) => set({ delay })}
            />
            <div className="flex justify-between font-mono text-xs text-ink-faint">
              <span>-5s</span>
              <span className="text-ink">{c.delay.toFixed(2)}s</span>
              <span>5s</span>
            </div>
            <p className="text-xs leading-relaxed text-ink-faint">
              Nudge if your face and voice look out of sync with the screen.
            </p>
          </Section>
        </>
      )}
    </>
  )
}
