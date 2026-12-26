import { useRef } from "react"
import { Minus, MousePointerClick, Plus, Trash2, WandSparkles } from "lucide-react"
import { editSection, useEditor } from "../../model/store"
import type { ZoomSegment } from "../../model/types"
import { formatTime } from "../../model/timeline"
import { deleteSelected, regenerateAutoZooms } from "../actions"
import { EmptyNote, Section, Segmented, Select, Slider, Toggle } from "../ui"

const DEPTH_NAMES: { value: string; label: string; depth?: number }[] = [
  { value: "subtle", label: "Subtle", depth: 1.5 },
  { value: "moderate", label: "Moderate", depth: 2 },
  { value: "strong", label: "Strong", depth: 2.5 },
  { value: "extreme", label: "Extreme", depth: 3 },
  { value: "custom", label: "Custom" },
]

/** Named preset + fine slider with step buttons (mirrors Cursorful's control). */
function DepthPicker({
  value,
  onChange,
}: {
  value: number
  onChange: (v: number) => void
}) {
  const preset =
    DEPTH_NAMES.find((d) => d.depth !== undefined && Math.abs(d.depth - value) < 0.01)
      ?.value ?? "custom"
  const clampDepth = (v: number) => Math.round(Math.min(4, Math.max(1.1, v)) * 100) / 100
  return (
    <div className="flex items-center gap-2">
      <Select
        ariaLabel="Zoom depth preset"
        className="w-[124px] shrink-0"
        value={preset}
        options={DEPTH_NAMES}
        onChange={(v) => {
          const d = DEPTH_NAMES.find((x) => x.value === v)?.depth
          if (d) onChange(d)
        }}
      />
      <button
        type="button"
        aria-label="Less zoom"
        onClick={() => onChange(clampDepth(value - 0.25))}
        className="grid h-7 w-6 shrink-0 place-items-center rounded-md text-ink-faint hover:text-ink"
      >
        <Minus size={15} />
      </button>
      <Slider
        ariaLabel="Zoom depth"
        value={value}
        min={1.1}
        max={4}
        step={0.05}
        onChange={onChange}
      />
      <button
        type="button"
        aria-label="More zoom"
        onClick={() => onChange(clampDepth(value + 0.25))}
        className="grid h-7 w-6 shrink-0 place-items-center rounded-md text-ink-faint hover:text-ink"
      >
        <Plus size={15} />
      </button>
    </div>
  )
}

function DepthValue({ value }: { value: number }) {
  return (
    <span className="font-mono text-xs text-ink-soft tabular-nums">{value.toFixed(2)}x</span>
  )
}

export function ZoomPanel() {
  const p = useEditor((s) => s.project)!
  const mode = useEditor((s) => s.zoomMode)
  const setMode = useEditor((s) => s.setZoomMode)
  const selected = useEditor((s) => s.selected)
  const seg = p.zoom.segments.find((s) => selected.includes(s.id))
  const clicks = p.events.filter((e) => e.type === "down").length

  const setSeg = (patch: Partial<ZoomSegment>) =>
    editSection("zoom", (z) => ({
      ...z,
      segments: z.segments.map((s) =>
        s.id === seg?.id ? { ...s, ...patch, auto: false } : s,
      ),
    }))

  return (
    <>
      <div className="px-6 pt-5">
        <Segmented
          value={mode}
          onChange={setMode}
          options={[
            { value: "segment", label: "Segment" },
            { value: "global", label: "Global" },
          ]}
        />
      </div>
      {mode === "global" ? (
        <>
          <Section title="Default depth" action={<DepthValue value={p.zoom.depth} />}>
            <DepthPicker
              value={p.zoom.depth}
              onChange={(depth) =>
                editSection("zoom", (z) => ({ ...z, depth }))
              }
            />
            <p className="text-xs leading-relaxed text-ink-faint">
              Used for new segments and auto zooms.
            </p>
            <Toggle
              label="Apply zooms"
              hint="Turn off to preview without any zoom"
              checked={p.zoom.apply}
              onChange={(apply) =>
                editSection("zoom", (z) => ({ ...z, apply }))
              }
            />
          </Section>
          <Section title="Auto zoom">
            <p className="text-[13px] leading-relaxed text-ink-soft">
              {clicks > 0
                ? `${clicks} click${
                    clicks === 1 ? "" : "s"
                  } recorded. Zooms start when you click 2+ times within 3 seconds, follow the cursor while you keep working in that area, then ease out. Single clicks don’t zoom.`
                : "This video has no click data. Record with the Chrome extension to get automatic zooms, or add segments manually."}
            </p>
            <button
              type="button"
              disabled={!clicks}
              onClick={regenerateAutoZooms}
              className="flex h-9 items-center justify-center gap-2 rounded-xl border border-line bg-surface text-[14px] font-semibold text-ink hover:bg-fill disabled:opacity-40"
            >
              <WandSparkles size={15} /> Regenerate from clicks
            </button>
            <p className="text-xs text-ink-faint">
              Manually edited segments are kept.
            </p>
          </Section>
        </>
      ) : !seg ? (
        <div className="p-6">
          <EmptyNote
            icon={<MousePointerClick size={18} />}
            title="No segment selected"
          >
            Click a zoom segment on the timeline to edit it, or use{" "}
            <b>Add segment</b>.
          </EmptyNote>
        </div>
      ) : (
        <>
          <Section
            title="Segment"
            action={
              <button
                type="button"
                onClick={deleteSelected}
                className="flex items-center gap-1 text-xs font-semibold text-red-500 hover:text-red-600"
              >
                <Trash2 size={13} /> Delete
              </button>
            }
          >
            <div className="flex justify-between rounded-xl bg-fill px-3 py-2 font-mono text-[12px] text-ink-soft">
              <span>{formatTime(seg.start)}</span>
              <span>→</span>
              <span>{formatTime(seg.end)}</span>
              <span className="text-ink">
                {(seg.end - seg.start).toFixed(2)}s
              </span>
            </div>
            <DepthPicker
              value={seg.depth}
              onChange={(depth) => setSeg({ depth })}
            />
          </Section>
          <Section title="Focus">
            <Segmented
              value={seg.target === "auto" ? "auto" : "fixed"}
              onChange={(v) =>
                setSeg({ target: v === "auto" ? "auto" : { x: 0.5, y: 0.5 } })
              }
              options={[
                {
                  value: "auto",
                  label: "Follow cursor",
                  disabled: p.events.length === 0,
                },
                { value: "fixed", label: "Fixed point" },
              ]}
            />
            {seg.target !== "auto" && (
              <FocusPicker
                aspect={p.sources.width / p.sources.height}
                x={seg.target.x}
                y={seg.target.y}
                onChange={(x, y) => setSeg({ target: { x, y } })}
              />
            )}
          </Section>
        </>
      )}
    </>
  )
}

function FocusPicker({
  aspect,
  x,
  y,
  onChange,
}: {
  aspect: number
  x: number
  y: number
  onChange: (x: number, y: number) => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  const pick = (cx: number, cy: number) => {
    const r = ref.current!.getBoundingClientRect()
    onChange(
      Math.min(1, Math.max(0, (cx - r.left) / r.width)),
      Math.min(1, Math.max(0, (cy - r.top) / r.height)),
    )
  }
  return (
    <div className="flex flex-col gap-1.5">
      <div
        ref={ref}
        role="slider"
        aria-label="Zoom focus point"
        aria-valuetext={`${Math.round(x * 100)}%, ${Math.round(y * 100)}%`}
        tabIndex={0}
        className="relative w-full cursor-crosshair overflow-hidden rounded-xl border border-line bg-[linear-gradient(135deg,var(--color-subtle),var(--color-fill))] bg-[size:auto]"
        style={{ aspectRatio: aspect }}
        onPointerDown={(e) => {
          useEditor.getState().beginGesture()
          pick(e.clientX, e.clientY)
          const move = (ev: PointerEvent) => pick(ev.clientX, ev.clientY)
          const up = () => {
            useEditor.getState().endGesture()
            window.removeEventListener("pointermove", move)
            window.removeEventListener("pointerup", up)
          }
          window.addEventListener("pointermove", move)
          window.addEventListener("pointerup", up)
        }}
      >
        <div className="absolute inset-0 bg-[linear-gradient(#dfe3ea_1px,transparent_1px),linear-gradient(90deg,#dfe3ea_1px,transparent_1px)] bg-[size:33.33%_33.33%]" />
        <div
          className="absolute h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-white bg-brand shadow-md"
          style={{ left: `${x * 100}%`, top: `${y * 100}%` }}
        />
      </div>
      <p className="text-xs text-ink-faint">
        Click or drag to choose where this zoom points.
      </p>
    </div>
  )
}
