import { useRef } from "react"
import { ImagePlus } from "lucide-react"
import { editSection, useEditor } from "../../model/store"
import type { Aspect, BackgroundType, StyleSettings } from "../../model/types"
import { GRADIENTS, SWATCHES, WALLPAPERS, uid } from "../../model/defaults"
import { gradientCss, wallpaperCss } from "../../engine/backgrounds"
import { putBlob } from "../../storage/idb"
import {
  cx,
  LabeledSlider,
  Row,
  Section,
  Segmented,
  Select,
  Toggle,
} from "../ui"

const ASPECTS: { value: Aspect; label: string }[] = [
  { value: "16:9", label: "16:9" },
  { value: "4:3", label: "4:3" },
  { value: "1:1", label: "1:1" },
  { value: "4:5", label: "4:5" },
  { value: "9:16", label: "9:16" },
  { value: "auto", label: "Auto" },
]

export function StylePanel() {
  const p = useEditor((s) => s.project)!
  const st = p.style
  const set = (fn: (s: StyleSettings) => StyleSettings) =>
    editSection("style", fn)
  const bg = st.background
  const setBg = (patch: Partial<StyleSettings["background"]>) =>
    set((s) => ({ ...s, background: { ...s.background, ...patch } }))
  const fileRef = useRef<HTMLInputElement>(null)
  const hasCursor = p.events.length > 0

  return (
    <>
      <Section title="Aspect ratio">
        <Select
          ariaLabel="Aspect ratio"
          className="w-28"
          value={st.aspect}
          options={ASPECTS}
          onChange={(aspect) => set((s) => ({ ...s, aspect }))}
        />
      </Section>

      <Section title="Background">
        <Segmented<BackgroundType>
          value={bg.type}
          onChange={(type) => setBg({ type })}
          options={[
            { value: "image", label: "Image" },
            { value: "hidden", label: "Hidden" },
            { value: "gradient", label: "Gradient" },
            { value: "color", label: "Color" },
          ]}
        />
        {bg.type === "gradient" && (
          <div className="grid grid-cols-6 gap-2">
            {GRADIENTS.map((_, i) => (
              <Swatch
                key={i}
                active={bg.gradient === i}
                style={{ background: gradientCss(i) }}
                onClick={() => setBg({ gradient: i })}
                label={`Gradient ${i + 1}`}
              />
            ))}
          </div>
        )}
        {bg.type === "image" && (
          <div className="grid grid-cols-4 gap-2">
            {WALLPAPERS.map((_, i) => (
              <Swatch
                key={i}
                wide
                active={!bg.customImage && bg.image === i}
                style={{ background: wallpaperCss(i) }}
                onClick={() => setBg({ image: i, customImage: undefined })}
                label={`Wallpaper ${i + 1}`}
              />
            ))}
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className={cx(
                "col-span-2 flex aspect-[2/0.75] items-center justify-center gap-1.5 rounded-xl border border-dashed text-[13px] font-semibold",
                bg.customImage
                  ? "border-brand bg-brand-soft text-brand-ink"
                  : "border-line text-ink-soft hover:bg-fill",
              )}
            >
              <ImagePlus size={15} />{" "}
              {bg.customImage ? "Custom image" : "Upload image"}
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={async (e) => {
                const f = e.target.files?.[0]
                e.target.value = ""
                if (!f) return
                const key = `bg-${uid()}`
                await putBlob(key, f)
                setBg({ customImage: key, type: "image" })
              }}
            />
          </div>
        )}
        {bg.type === "color" && (
          <div className="grid grid-cols-8 gap-2">
            {SWATCHES.map((c) => (
              <Swatch
                key={c}
                active={bg.color === c}
                style={{ background: c }}
                onClick={() => setBg({ color: c })}
                label={c}
              />
            ))}
            <label className="col-span-8 mt-1 flex items-center gap-2 text-[13px] text-ink-soft">
              <input
                type="color"
                value={bg.color}
                onChange={(e) => setBg({ color: e.target.value })}
                className="h-8 w-10 cursor-pointer rounded-md border border-line bg-surface p-0.5"
              />
              Custom color <span className="font-mono text-xs">{bg.color}</span>
            </label>
          </div>
        )}
        {bg.type !== "hidden" && (
          <LabeledSlider
            label="Padding"
            value={bg.padding}
            min={0}
            max={0.2}
            step={0.005}
            format={(v) => `${(v * 100).toFixed(1).replace(/\.0$/, "")}%`}
            onChange={(padding) => setBg({ padding })}
          />
        )}
      </Section>

      <Section title="Cursor">
        <Toggle
          label="Overlay cursor"
          hint={
            hasCursor
              ? "Redrawn from recorded mouse movement"
              : "Needs cursor data from an extension recording"
          }
          checked={st.cursor.overlay && hasCursor}
          disabled={!hasCursor}
          onChange={(overlay) =>
            set((s) => ({ ...s, cursor: { ...s.cursor, overlay } }))
          }
        />
        <Row label="Size">
          <Select
            ariaLabel="Cursor size"
            className="w-32"
            value={st.cursor.size}
            onChange={(size) =>
              set((s) => ({ ...s, cursor: { ...s.cursor, size } }))
            }
            options={[
              { value: "small", label: "Small" },
              { value: "medium", label: "Medium" },
              { value: "large", label: "Large" },
              { value: "xl", label: "Extra large" },
            ]}
          />
        </Row>
        <Toggle
          label="Smooth movement"
          checked={st.cursor.smooth}
          onChange={(smooth) =>
            set((s) => ({ ...s, cursor: { ...s.cursor, smooth } }))
          }
        />
        <Toggle
          label="Movement sway"
          checked={st.cursor.sway}
          onChange={(sway) =>
            set((s) => ({ ...s, cursor: { ...s.cursor, sway } }))
          }
        />
        <Toggle
          label="Cursor shadow"
          checked={st.cursor.shadow}
          onChange={(shadow) =>
            set((s) => ({ ...s, cursor: { ...s.cursor, shadow } }))
          }
        />
      </Section>

      <Section title="Click animation">
        <Row label="Style">
          <Select
            ariaLabel="Click style"
            className="w-32"
            value={st.click.style}
            onChange={(style) =>
              set((s) => ({ ...s, click: { ...s.click, style } }))
            }
            options={[
              { value: "orb", label: "Orb" },
              { value: "ring", label: "Ring" },
              { value: "none", label: "None" },
            ]}
          />
        </Row>
        <Row label="Force">
          <Select
            ariaLabel="Click force"
            className="w-32"
            value={st.click.force}
            onChange={(force) =>
              set((s) => ({ ...s, click: { ...s.click, force } }))
            }
            options={[
              { value: "subtle", label: "Subtle" },
              { value: "moderate", label: "Moderate" },
              { value: "strong", label: "Strong" },
            ]}
          />
        </Row>
        <Row label="Color">
          <input
            type="color"
            aria-label="Click color"
            value={st.click.color}
            onChange={(e) =>
              set((s) => ({
                ...s,
                click: { ...s.click, color: e.target.value },
              }))
            }
            className="h-8 w-10 cursor-pointer rounded-lg border border-line bg-surface p-0.5"
          />
        </Row>
      </Section>
    </>
  )
}

function Swatch({
  active,
  style,
  onClick,
  label,
  wide,
}: {
  active: boolean
  style: React.CSSProperties
  onClick: () => void
  label: string
  wide?: boolean
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={active}
      onClick={onClick}
      style={style}
      className={cx(
        "rounded-xl border border-black/5 transition-transform hover:scale-[1.04] focus-visible:outline-none",
        wide ? "aspect-[4/3]" : "aspect-square",
        active
          ? "ring-2 ring-brand ring-offset-2 ring-offset-surface"
          : "shadow-[inset_0_0_0_1px_rgba(0,0,0,0.04)]",
      )}
    />
  )
}
