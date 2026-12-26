import { useEffect, useRef, useState } from "react"
import { CircleAlert, Plus, X } from "lucide-react"
import { editSection, useEditor } from "../../model/store"
import type { Caption, CaptionSettings } from "../../model/types"
import { uid } from "../../model/defaults"
import { captionAt, sortCaptions } from "../../captions/group"
import { LANGUAGES, WHISPER_MODELS, useTranscribe } from "../../captions/transcribe"
import { useEditorCtx } from "../context"
import { cx, Row, Section, Segmented, Select, Toggle } from "../ui"

const COLORS = ["#ffffff", "#000000", "#86efac", "#fde047", "#f472b6", "#60a5fa", "#f97316", "#ef4444"]

export function fmtCaptionTime(t: number) {
  const m = Math.floor(t / 60)
  const s = t - m * 60
  return `${m}:${s.toFixed(3).padStart(6, "0")}`
}

export function parseCaptionTime(v: string): number | null {
  const m = v.trim().match(/^(?:(\d+):)?(\d+(?:\.\d+)?)$/)
  if (!m) return null
  return (m[1] ? Number(m[1]) * 60 : 0) + Number(m[2])
}

function ColorChip({
  label,
  value,
  onChange,
  allowNone,
}: {
  label: string
  value: string | null
  onChange: (v: string | null) => void
  allowNone?: boolean
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false)
    window.addEventListener("mousedown", close)
    return () => window.removeEventListener("mousedown", close)
  }, [open])
  return (
    <div ref={ref} className="relative flex flex-col gap-1.5">
      <span className="text-[13px] text-ink-soft">{label}</span>
      <button
        type="button"
        aria-label={`${label}: ${value ?? "none"}`}
        onClick={() => setOpen((o) => !o)}
        className="relative h-10 w-10 overflow-hidden rounded-lg border border-line bg-surface shadow-[inset_0_0_0_2px_var(--color-surface)]"
        style={value ? { background: value } : undefined}
      >
        {!value && <span className="absolute top-1/2 left-1/2 h-px w-[140%] -translate-x-1/2 -translate-y-1/2 -rotate-45 bg-red-500" />}
      </button>
      {open && (
        <div className="absolute top-full left-0 z-30 mt-1 w-[184px] rounded-xl border border-line bg-surface p-2.5 shadow-xl">
          <div className="grid grid-cols-4 gap-1.5">
            {COLORS.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={c}
                onClick={() => (onChange(c), setOpen(false))}
                className={cx("h-8 rounded-md border border-black/10", value === c && "ring-2 ring-brand ring-offset-1 ring-offset-surface")}
                style={{ background: c }}
              />
            ))}
          </div>
          <div className="mt-2 flex items-center gap-2">
            <input
              type="color"
              aria-label={`Custom ${label}`}
              value={value ?? "#ffffff"}
              onChange={(e) => onChange(e.target.value)}
              className="h-8 w-10 cursor-pointer rounded-md border border-line p-0.5"
            />
            {allowNone && (
              <button
                type="button"
                onClick={() => (onChange(null), setOpen(false))}
                className="h-8 flex-1 rounded-md bg-fill text-[12px] font-semibold text-ink-soft hover:text-ink"
              >
                None
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

/** Re-render only when the caption under the playhead changes. */
function useActiveCaption(items: Caption[]) {
  const { playback } = useEditorCtx()
  const [id, setId] = useState<string | undefined>(() => captionAt(items, playback.time)?.id)
  useEffect(() => {
    const update = () => setId(captionAt(items, playback.time)?.id)
    update()
    return playback.subscribe(update)
  }, [items, playback])
  return id
}

export function CaptionsPanel() {
  const p = useEditor((s) => s.project)!
  const { playback, media } = useEditorCtx()
  const job = useTranscribe()
  const [model, setModel] = useState<string>(WHISPER_MODELS[1].id)
  const [language, setLanguage] = useState(p.captions.language ?? "")
  const s = p.captions.settings
  const items = p.captions.items
  const activeId = useActiveCaption(items)
  const hasAudio = !!media.screenBlob || !!media.micBlob
  const busy = job.status === "loading" || job.status === "running"

  const setS = (patch: Partial<CaptionSettings>) => editSection("captions", (c) => ({ ...c, settings: { ...c.settings, ...patch } }))
  const setItems = (fn: (items: Caption[]) => Caption[], silent = false) =>
    editSection("captions", (c) => ({ ...c, items: fn(c.items) }), silent)
  const patchItem = (id: string, patch: Partial<Caption>, silent = false) =>
    setItems((list) => sortCaptions(list.map((c) => (c.id === id ? { ...c, ...patch } : c))), silent)

  const addAtPlayhead = () => {
    const t = playback.time
    const next = items.find((c) => c.start > t)
    const end = Math.min(p.duration, next ? next.start : t + 2, t + 2)
    const cap: Caption = { id: uid(), start: Math.round(t * 1000) / 1000, end: Math.max(t + 0.3, end), text: "New caption" }
    setItems((list) => sortCaptions([...list, cap]))
    requestAnimationFrame(() => document.getElementById(`caption-${cap.id}`)?.focus())
  }

  const generate = () => {
    if (items.length && !confirm("Replace the existing captions with a new transcription?")) return
    job.run(p, media, { model, language })
  }

  return (
    <>
      <Section title="Style">
        <Toggle label="Show captions" checked={s.show} onChange={(show) => setS({ show })} />
        <Row label="Caption size">
          <Select
            ariaLabel="Caption size"
            className="w-28"
            value={s.size}
            onChange={(size) => setS({ size })}
            options={[
              { value: "small", label: "Small" },
              { value: "medium", label: "Medium" },
              { value: "large", label: "Large" },
            ]}
          />
        </Row>
        <Row label="Position">
          <div className="w-36">
            <Segmented
              size="sm"
              value={s.position}
              onChange={(position) => setS({ position })}
              options={[
                { value: "bottom", label: "Bottom" },
                { value: "top", label: "Top" },
              ]}
            />
          </div>
        </Row>
        <div className="flex gap-4">
          <ColorChip label="Fill" value={s.fill} onChange={(v) => setS({ fill: v ?? "#ffffff" })} />
          <ColorChip label="Stroke" value={s.stroke} allowNone onChange={(stroke) => setS({ stroke })} />
          <ColorChip label="Background" value={s.background} allowNone onChange={(background) => setS({ background })} />
        </div>
        <div className="flex gap-4">
          <ColorChip label="Active fill" value={s.activeFill} onChange={(v) => setS({ activeFill: v ?? "#ffffff" })} />
          <ColorChip label="Active stroke" value={s.activeStroke} allowNone onChange={(activeStroke) => setS({ activeStroke })} />
        </div>
        <Toggle
          label="Fall back to Active style"
          hint="For captions without word timings"
          checked={s.fallbackActive}
          onChange={(fallbackActive) => setS({ fallbackActive })}
        />
      </Section>

      <Section title="Captions">
        {hasAudio ? (
          <>
            <Row label="Model">
              <Select
                ariaLabel="Speech model"
                className="w-44"
                value={model}
                onChange={setModel}
                options={WHISPER_MODELS.map((m) => ({ value: m.id, label: `${m.label} · ${m.size}` }))}
              />
            </Row>
            <Row label="Language">
              <Select ariaLabel="Spoken language" className="w-44" value={language} onChange={setLanguage} options={LANGUAGES} />
            </Row>
            {busy ? (
              <div className="flex flex-col gap-2 rounded-2xl border border-line bg-subtle p-3">
                <div className="h-2 overflow-hidden rounded-full bg-surface">
                  <div
                    className="h-full rounded-full bg-brand transition-[width] duration-300"
                    style={{ width: `${Math.max(3, job.progress * 100)}%` }}
                  />
                </div>
                <div className="flex items-center justify-between gap-2 text-[12px] text-brand-ink">
                  <span className="truncate">{job.phase}…</span>
                  <button type="button" onClick={job.cancel} className="font-semibold text-ink-soft hover:text-ink">
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <button type="button" onClick={generate} className="btn-brand h-11 rounded-2xl text-[15px] font-bold">
                Generate captions from audio
              </button>
            )}
            {job.status === "done" && <p className="text-xs text-brand-ink">{job.phase}{job.device ? ` · ${job.device === "webgpu" ? "GPU" : "CPU"}` : ""}</p>}
            {job.status === "error" && (
              <div className="flex gap-2 rounded-xl bg-red-50 dark:bg-red-500/10 p-3 text-[12.5px] text-red-700 dark:text-red-300">
                <CircleAlert size={15} className="mt-0.5 shrink-0" /> {job.error}
              </div>
            )}
            <p className="text-xs leading-relaxed text-ink-faint">
              Runs Whisper in this browser. The model downloads once from Hugging Face, then works offline; your audio never leaves the device.
            </p>
          </>
        ) : (
          <p className="text-[13px] leading-relaxed text-ink-soft">
            This project has no audio, so captions can only be added by hand. Record with the microphone on to transcribe automatically.
          </p>
        )}
        <button
          type="button"
          onClick={addAtPlayhead}
          className="flex h-11 items-center justify-center gap-2 rounded-2xl border border-dashed border-line-strong bg-canvas text-[14px] font-medium text-ink-soft hover:bg-fill hover:text-ink"
        >
          <Plus size={16} /> Add caption at playhead
        </button>
        {items.length === 0 && <p className="py-2 text-center text-[13px] text-ink-faint italic">No captions yet.</p>}
        <div className="flex flex-col gap-2.5">
          {items.map((c) => (
            <CaptionCard
              key={c.id}
              c={c}
              active={c.id === activeId}
              onSeek={() => playback.seek(c.start + 0.001)}
              onPatch={(patch, silent) => patchItem(c.id, patch, silent)}
              onDelete={() => setItems((list) => list.filter((x) => x.id !== c.id))}
            />
          ))}
        </div>
      </Section>
    </>
  )
}

function TimeField({ value, onCommit, label }: { value: number; onCommit: (v: number) => void; label: string }) {
  const [draft, setDraft] = useState<string | null>(null)
  return (
    <input
      aria-label={label}
      value={draft ?? fmtCaptionTime(value)}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        const v = draft === null ? null : parseCaptionTime(draft)
        if (v !== null && Math.abs(v - value) > 1e-4) onCommit(v)
        setDraft(null)
      }}
      onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
      className="w-[88px] rounded-md bg-transparent px-1 py-0.5 font-mono text-[12.5px] text-ink outline-none hover:bg-surface focus:bg-surface focus:ring-2 focus:ring-brand/30"
    />
  )
}

function CaptionCard({
  c,
  active,
  onSeek,
  onPatch,
  onDelete,
}: {
  c: Caption
  active: boolean
  onSeek: () => void
  onPatch: (patch: Partial<Caption>, silent?: boolean) => void
  onDelete: () => void
}) {
  const { beginGesture, endGesture } = useEditor.getState()
  return (
    <div
      className={cx(
        "group overflow-hidden rounded-xl border transition-colors",
        active ? "border-brand shadow-[0_0_0_3px_rgba(24,24,27,0.12)]" : "border-line",
      )}
    >
      <div className="flex items-center gap-1 border-b border-line bg-canvas px-2 py-1">
        <TimeField label="Caption start" value={c.start} onCommit={(start) => onPatch({ start: Math.max(0, Math.min(start, c.end - 0.1)) })} />
        <button type="button" onClick={onSeek} title="Jump to caption" className="px-1 text-ink-faint hover:text-ink">
          →
        </button>
        <TimeField label="Caption end" value={c.end} onCommit={(end) => onPatch({ end: Math.max(end, c.start + 0.1) })} />
        <button
          type="button"
          aria-label="Delete caption"
          onClick={onDelete}
          className="ml-auto grid h-6 w-6 place-items-center rounded-md text-ink-faint opacity-0 group-hover:opacity-100 hover:bg-red-50 dark:hover:bg-red-500/15 hover:text-red-500 focus:opacity-100"
        >
          <X size={14} />
        </button>
      </div>
      <textarea
        id={`caption-${c.id}`}
        aria-label="Caption text"
        value={c.text}
        rows={2}
        onFocus={(e) => {
          beginGesture()
          if (c.text === "New caption") e.currentTarget.select()
        }}
        onBlur={endGesture}
        onChange={(e) => onPatch({ text: e.target.value, words: undefined })}
        className="block w-full resize-none bg-surface px-3 py-2 text-[14px] leading-snug text-ink outline-none"
      />
    </div>
  )
}
