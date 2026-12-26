import { editSection, useEditor } from "../../model/store"
import type { CropSettings } from "../../model/types"
import { LabeledSlider, Section, Segmented, Toggle } from "../ui"

export function CropPanel() {
  const p = useEditor((s) => s.project)!
  const c = p.crop
  const set = (patch: Partial<CropSettings>) =>
    editSection("crop", (x) => ({ ...x, ...patch }))
  const setInset = (k: keyof CropSettings["inset"], v: number) =>
    editSection("crop", (x) => ({ ...x, inset: { ...x.inset, [k]: v } }))
  const hidden = p.style.background.type === "hidden"
  return (
    <>
      <Section title="Browser frame">
        <Segmented
          value={c.frame}
          onChange={(frame) => set({ frame })}
          options={[
            { value: "default", label: "Default" },
            { value: "minimal", label: "Minimal" },
            { value: "hidden", label: "Hidden" },
          ]}
        />
        {hidden && (
          <p className="text-xs text-ink-faint">
            The frame is not drawn while the background is hidden.
          </p>
        )}
        <Toggle
          label="Frame shadow"
          checked={c.shadow}
          onChange={(shadow) => set({ shadow })}
        />
        <Toggle
          label="Frame border"
          checked={c.border}
          onChange={(border) => set({ border })}
        />
        <LabeledSlider
          label="Corner radius"
          value={c.radius}
          min={0}
          max={0.04}
          step={0.001}
          format={(v) => `${Math.round(v * 2500)}`}
          onChange={(radius) => set({ radius })}
        />
      </Section>
      <Section title="Inset">
        <div className="grid grid-cols-[1fr_1.3fr_1fr] grid-rows-[auto_1fr_auto] items-center gap-2">
          <div className="col-start-2 flex items-center justify-center gap-2">
            <InsetInput label="Top" value={c.inset.top} onChange={(v) => setInset("top", v)} />
          </div>
          <div className="row-start-2 flex flex-col gap-1">
            <InsetInput label="Left" value={c.inset.left} onChange={(v) => setInset("left", v)} stacked />
          </div>
          <div className="relative col-start-2 row-start-2 aspect-[4/3] rounded-lg bg-fill-hover">
            <div
              className="absolute rounded-sm border border-dashed border-brand bg-surface"
              style={{
                top: `${c.inset.top * 100}%`,
                right: `${c.inset.right * 100}%`,
                bottom: `${c.inset.bottom * 100}%`,
                left: `${c.inset.left * 100}%`,
              }}
            />
          </div>
          <div className="col-start-3 row-start-2 flex flex-col gap-1">
            <InsetInput label="Right" value={c.inset.right} onChange={(v) => setInset("right", v)} stacked />
          </div>
          <div className="col-start-2 row-start-3 flex items-center justify-center gap-2">
            <InsetInput label="Bottom" value={c.inset.bottom} onChange={(v) => setInset("bottom", v)} />
          </div>
        </div>
        <p className="text-xs leading-relaxed text-ink-faint">
          Percent of the captured page to trim from each edge, e.g. to hide a cookie banner.
        </p>
        <button
          type="button"
          onClick={() => set({ inset: { top: 0, right: 0, bottom: 0, left: 0 } })}
          className="self-start rounded-lg border-2 border-line px-3 py-1 text-[13px] font-bold text-ink hover:bg-fill"
        >
          Reset inset
        </button>
      </Section>
    </>
  )
}

function InsetInput({
  label,
  value,
  onChange,
  stacked,
}: {
  label: string
  value: number
  onChange: (v: number) => void
  stacked?: boolean
}) {
  return (
    <label className={stacked ? "flex flex-col gap-1" : "flex items-center gap-2"}>
      <span className="text-[13px] text-ink">{label}</span>
      <input
        type="number"
        min={0}
        max={40}
        step={0.5}
        value={Math.round(value * 1000) / 10}
        onChange={(e) => {
          const n = Number(e.target.value)
          if (Number.isFinite(n)) onChange(Math.min(40, Math.max(0, n)) / 100)
        }}
        className="h-8 w-16 rounded-lg bg-fill px-2 text-[13px] font-semibold text-ink tabular-nums outline-none focus:ring-2 focus:ring-brand/30"
      />
    </label>
  )
}
