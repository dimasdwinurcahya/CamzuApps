import { Layers, Trash2 } from "lucide-react"
import { editSection, useEditor } from "../../model/store"
import type { FxSegment } from "../../model/types"
import { formatTime } from "../../model/timeline"
import { deleteSelected } from "../actions"
import { KIND_META } from "../segmentKinds"
import { EmptyNote, LabeledSlider, Row, Section, Segmented, Toggle } from "../ui"

const pct = (v: number) => `${Math.round(v * 100)}%`

/** Settings for the selected crop / speed / audio / text / blur segment. */
export function SegmentPanel() {
  const p = useEditor((s) => s.project)!
  const selected = useEditor((s) => s.selected)
  const seg = p.segments.find((s) => selected.includes(s.id))
  if (!seg)
    return (
      <div className="p-6">
        <EmptyNote icon={<Layers size={18} />} title="No segment selected">
          Click a segment on the timeline, or use <b>Add segment</b> to create one.
        </EmptyNote>
      </div>
    )
  const set = (patch: Partial<FxSegment>) =>
    editSection("segments", (list) =>
      list.map((s) => (s.id === seg.id ? ({ ...s, ...patch } as FxSegment) : s)),
    )
  const meta = KIND_META[seg.kind]
  const Icon = meta.icon
  return (
    <>
      <Section title={`${meta.label} segment`}>
        <div className="flex items-center gap-3 rounded-xl bg-fill p-3">
          <span className="grid h-9 w-9 place-items-center rounded-lg bg-surface text-ink-soft">
            <Icon size={17} />
          </span>
          <div className="flex-1 font-mono text-xs text-ink-soft">
            {formatTime(seg.start)} → {formatTime(seg.end)}
            <div className="text-ink-faint">{(seg.end - seg.start).toFixed(2)}s</div>
          </div>
          <button
            type="button"
            onClick={deleteSelected}
            aria-label="Delete segment"
            className="grid h-8 w-8 place-items-center rounded-lg text-ink-faint hover:bg-surface hover:text-red-600"
          >
            <Trash2 size={15} />
          </button>
        </div>
      </Section>

      {seg.kind === "speed" && (
        <Section title="Speed">
          <Segmented
            value={String(seg.rate)}
            onChange={(v) => set({ rate: Number(v) })}
            options={["0.5", "1.5", "2", "4", "8"].map((v) => ({ value: v, label: `${v}x` }))}
          />
          <LabeledSlider
            label="Custom speed"
            value={seg.rate}
            min={0.25}
            max={8}
            step={0.25}
            format={(v) => `${v.toFixed(2)}x`}
            onChange={(rate) => set({ rate })}
          />
          <p className="text-xs leading-relaxed text-ink-faint">
            Speeds up or slows down this part in the preview and export. Audio
            follows the speed, so its pitch changes too.
          </p>
        </Section>
      )}

      {seg.kind === "audio" && (
        <Section title="Audio">
          <Toggle
            label="Mute this part"
            checked={seg.volume === 0}
            onChange={(m) => set({ volume: m ? 0 : 1 })}
          />
          <LabeledSlider
            label="Volume"
            value={seg.volume}
            min={0}
            max={2}
            step={0.05}
            format={pct}
            left="Mute"
            right="200%"
            onChange={(volume) => set({ volume })}
          />
          <p className="text-xs leading-relaxed text-ink-faint">
            Applies to system audio, microphone and click sounds inside this segment.
          </p>
        </Section>
      )}

      {seg.kind === "crop" && (
        <Section title="Crop">
          {(["top", "right", "bottom", "left"] as const).map((side) => (
            <LabeledSlider
              key={side}
              label={side[0].toUpperCase() + side.slice(1)}
              value={seg.inset[side]}
              min={0}
              max={0.45}
              step={0.005}
              format={pct}
              onChange={(v) => set({ inset: { ...seg.inset, [side]: v } })}
            />
          ))}
          <button
            type="button"
            onClick={() => set({ inset: { top: 0, right: 0, bottom: 0, left: 0 } })}
            className="h-9 self-start rounded-xl border border-line bg-surface px-3 text-sm font-semibold text-ink hover:bg-fill"
          >
            Reset crop
          </button>
          <p className="text-xs leading-relaxed text-ink-faint">
            Replaces the global crop while this segment plays.
          </p>
        </Section>
      )}

      {seg.kind === "text" && (
        <Section title="Text">
          <textarea
            aria-label="Text"
            value={seg.text}
            rows={3}
            onChange={(e) => set({ text: e.target.value })}
            className="w-full resize-none rounded-xl border border-line bg-surface px-3 py-2 text-[14px] outline-none focus:border-brand focus:ring-2 focus:ring-line"
          />
          <LabeledSlider
            label="Size"
            value={seg.size}
            min={0.02}
            max={0.16}
            step={0.002}
            format={(v) => `${Math.round(v * 1000) / 10}`}
            onChange={(size) => set({ size })}
          />
          <LabeledSlider label="Horizontal position" value={seg.x} min={0.05} max={0.95} step={0.005} format={pct} onChange={(x) => set({ x })} />
          <LabeledSlider label="Vertical position" value={seg.y} min={0.05} max={0.95} step={0.005} format={pct} onChange={(y) => set({ y })} />
          <Row label="Color">
            <input
              type="color"
              aria-label="Text color"
              value={seg.color}
              onChange={(e) => set({ color: e.target.value })}
              className="h-8 w-10 cursor-pointer rounded-md border border-line bg-surface p-0.5"
            />
          </Row>
          <Toggle
            label="Background"
            checked={seg.background}
            onChange={(background) => set({ background })}
          />
        </Section>
      )}

      {seg.kind === "blur" && (
        <Section title="Blur area">
          <LabeledSlider label="Strength" value={seg.amount} min={0.2} max={3} step={0.05} format={(v) => `${v.toFixed(1)}`} onChange={(amount) => set({ amount })} />
          {(
            [
              ["x", "Left"],
              ["y", "Top"],
              ["w", "Width"],
              ["h", "Height"],
            ] as const
          ).map(([k, label]) => (
            <LabeledSlider
              key={k}
              label={label}
              value={seg.rect[k]}
              min={k === "w" || k === "h" ? 0.03 : 0}
              max={1}
              step={0.005}
              format={pct}
              onChange={(v) => {
                const r = { ...seg.rect, [k]: v }
                r.w = Math.min(r.w, 1 - r.x)
                r.h = Math.min(r.h, 1 - r.y)
                set({ rect: r })
              }}
            />
          ))}
          <p className="text-xs leading-relaxed text-ink-faint">
            Hide passwords, emails or other private details on screen.
          </p>
        </Section>
      )}
    </>
  )
}
