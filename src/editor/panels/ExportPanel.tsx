import { useState } from "react"
import { Clapperboard, Crown, ExternalLink, Film, Link2 } from "lucide-react"
import {
  driveConfigured,
  extensionRedirectUri,
  hasBuiltInClientId,
  isValidClientId,
  setGoogleClientId,
} from "../../cloud/googleAuth"
import { editSection, useEditor } from "../../model/store"
import { isPro, type DriveShare, type ExportSettings, type Resolution } from "../../model/types"
import { outputDuration } from "../../model/timeline"
import { outputSize } from "../../engine/compose"
import { supportsWebCodecs } from "../../export/exporter"
import { useExportJob } from "../../export/job"
import { useEditorCtx } from "../context"
import {
  Badge,
  LabeledSlider,
  Row,
  Section,
  Segmented,
  Select,
  Toggle,
} from "../ui"

const RES: { value: Resolution; label: string }[] = [
  { value: "720p", label: "720p" },
  { value: "1080p", label: "1080p" },
  { value: "1440p", label: "1440p" },
  { value: "4k", label: "4K" },
]

export function ExportPanel() {
  const p = useEditor((s) => s.project)!
  const { media } = useEditorCtx()
  const job = useExportJob()
  const e = p.export
  const set = (patch: Partial<ExportSettings>) =>
    editSection("export", (x) => ({ ...x, ...patch }), true)
  const dur = outputDuration(p)
  const size = outputSize(p, p.sources.width, p.sources.height, e.resolution)
  const estMb =
    e.format === "mp4"
      ? (size.w * size.h * e.fps * (0.04 + 0.16 * e.quality) * dur) / 8 / 1e6
      : null
  const gifH = Math.round((e.gifWidth * size.h) / size.w)

  return (
    <>
      <div className="px-6 pt-4">
        <Segmented
          value={e.format === "gif" ? "gif" : "local"}
          onChange={(v) => set({ format: v === "gif" ? "gif" : "mp4" })}
          options={[
            { value: "local", label: "Local" },
            { value: "gif", label: "GIF" },
            {
              value: "link",
              label: "Link",
              disabled: true,
              title:
                "Shareable links need a cloud backend — not part of the offline edition.",
            },
          ]}
        />
      </div>
      <Section title={e.format === "gif" ? "GIF settings" : "Video settings"}>
        {p.sources.mic && e.format === "mp4" && (
          <LabeledSlider
            label="Microphone audio"
            value={p.audio.mic}
            min={0}
            max={1}
            format={(v) => `${Math.round(v * 100)}%`}
            onChange={(mic) => editSection("audio", (a) => ({ ...a, mic }))}
          />
        )}
        {p.sources.webcam && (
          <Toggle
            label="Show camera"
            checked={e.showCamera}
            onChange={(showCamera) => set({ showCamera })}
          />
        )}
        {p.captions.items.length > 0 && (
          <Toggle
            label="Show captions"
            checked={e.showCaptions}
            onChange={(showCaptions) => set({ showCaptions })}
          />
        )}
        {e.format === "mp4" ? (
          <>
            <Row label="Resolution" hint={`${size.w} × ${size.h}`}>
              <Select
                ariaLabel="Resolution"
                className="w-28"
                value={e.resolution}
                options={RES.map((r) => ({
                  ...r,
                  label:
                    r.value === "4k" && isPro ? `${r.label} (Pro)` : r.label,
                }))}
                onChange={(resolution) => set({ resolution })}
              />
            </Row>
            <Row label="Frame rate">
              <Select
                ariaLabel="Frame rate"
                className="w-28"
                value={e.fps}
                options={[
                  { value: 30, label: "30 fps" },
                  { value: 60, label: "60 fps" },
                ]}
                onChange={(fps) => set({ fps })}
              />
            </Row>
            <LabeledSlider
              label="Quality"
              value={e.quality}
              min={0.1}
              max={1}
              step={0.05}
              format={(v) => `${Math.round(v * 100)}`}
              onChange={(quality) => set({ quality })}
              left="Smaller file size"
              right="Higher quality"
            />
          </>
        ) : (
          <>
            <Row label="Width" hint={`${e.gifWidth} × ${gifH}`}>
              <Select
                ariaLabel="GIF width"
                className="w-28"
                value={e.gifWidth}
                options={[
                  { value: 480, label: "480 px" },
                  { value: 640, label: "640 px" },
                  { value: 800, label: "800 px" },
                ]}
                onChange={(gifWidth) => set({ gifWidth })}
              />
            </Row>
            <Row label="Frame rate">
              <Select
                ariaLabel="GIF frame rate"
                className="w-28"
                value={e.gifFps}
                options={[
                  { value: 10, label: "10 fps" },
                  { value: 15, label: "15 fps" },
                  { value: 20, label: "20 fps" },
                ]}
                onChange={(gifFps) => set({ gifFps })}
              />
            </Row>
            <p className="text-xs leading-relaxed text-ink-faint">
              GIFs have no sound and get large quickly — keep them short.
            </p>
          </>
        )}
      </Section>
      <div className="flex flex-col gap-3 px-6 pt-1 pb-6">
        <div className="flex items-center justify-between rounded-xl bg-fill px-3.5 py-2.5 text-[13px] text-ink-soft">
          <span className="flex items-center gap-1.5">
            <Film size={14} /> {dur.toFixed(1)}s
          </span>
          {estMb !== null && (
            <span>≈ {estMb < 1 ? estMb.toFixed(1) : Math.round(estMb)} MB</span>
          )}
          <span>
            {e.format === "gif" ? "GIF" : supportsWebCodecs() ? "MP4" : "WebM"}
          </span>
        </div>
        <button
          type="button"
          disabled={job.status === "running"}
          onClick={() => job.run(p, media)}
          className="btn-brand relative flex h-12 items-center justify-center gap-2 rounded-2xl text-[16px] font-bold transition-transform hover:brightness-[1.03] active:scale-[0.99] disabled:opacity-60"
        >
          <Clapperboard size={18} />{" "}
          {job.status === "running"
            ? "Exporting…"
            : e.format === "gif"
              ? "Export GIF"
              : "Export video"}
          {isPro && (
            <span className="absolute -top-2 -right-2 grid h-6 w-6 place-items-center rounded-full bg-amber-400 text-white">
              <Crown size={13} />
            </span>
          )}
        </button>
        <DriveSetup />
        <button
          type="button"
          disabled={job.status === "running" || !driveConfigured()}
          title={driveConfigured() ? "Export, upload to your Google Drive and copy a share link" : "Google Drive not configured"}
          onClick={() => job.run(p, media, "drive")}
          className="flex h-11 items-center justify-center gap-2 rounded-2xl border border-line bg-surface text-[15px] font-semibold text-ink hover:bg-fill disabled:cursor-not-allowed disabled:opacity-50"
        >
          <DriveIcon /> Share via Google Drive
        </button>
        {!!p.shares?.length && <SharedLinks shares={p.shares} />}
        <p className="flex items-start gap-1.5 text-xs leading-relaxed text-ink-faint">
          <Link2 size={13} className="mt-0.5 shrink-0" /> Rendering happens
          entirely in this browser. Nothing is uploaded unless you choose
          Google Drive (it goes to your own Drive).
          {!supportsWebCodecs() &&
            " Your browser lacks WebCodecs, so export runs in real time."}
        </p>
        {!isPro && (
          <Badge tone="green">All export options are free in this build</Badge>
        )}
      </div>
    </>
  )
}

/** Paste-once Client ID form, shown when the build has no VITE_GOOGLE_CLIENT_ID. */
function DriveSetup() {
  const [, force] = useState(0)
  const [value, setValue] = useState("")
  const [open, setOpen] = useState(!driveConfigured())
  if (hasBuiltInClientId()) return null
  const redirect = extensionRedirectUri()
  if (driveConfigured() && !open)
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="self-start text-[12px] font-semibold text-ink-faint underline-offset-2 hover:text-ink hover:underline"
      >
        Google Drive connected · change Client ID
      </button>
    )
  const ok = isValidClientId(value)
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-line bg-fill p-3">
      <p className="text-[13px] font-semibold text-ink">Connect Google Drive</p>
      <p className="text-xs leading-relaxed text-ink-soft">
        Paste your OAuth Client ID (Google Cloud Console → Credentials). It is
        saved in this browser only.
      </p>
      <input
        aria-label="Google OAuth Client ID"
        placeholder="1234-abc.apps.googleusercontent.com"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        className="h-9 rounded-lg border border-line bg-surface px-2.5 font-mono text-[12px] outline-none focus:border-brand focus:ring-2 focus:ring-line"
      />
      {redirect && (
        <p className="text-[11.5px] leading-relaxed text-ink-faint">
          Add this Authorized redirect URI to the same client:{" "}
          <span className="font-mono break-all text-ink-soft select-all">{redirect}</span>
        </p>
      )}
      <div className="flex gap-2">
        <button
          type="button"
          disabled={!ok}
          onClick={() => {
            setGoogleClientId(value)
            setValue("")
            setOpen(false)
            force((n) => n + 1)
          }}
          className="btn-brand h-8 rounded-lg px-3 text-[13px] font-bold disabled:opacity-50"
        >
          Save
        </button>
        {driveConfigured() && (
          <button
            type="button"
            onClick={() => {
              setGoogleClientId(null)
              setOpen(true)
              force((n) => n + 1)
            }}
            className="h-8 rounded-lg px-3 text-[13px] font-semibold text-ink-soft hover:bg-surface"
          >
            Disconnect
          </button>
        )}
      </div>
    </div>
  )
}

function DriveIcon() {
  return (
    <svg width="17" height="15" viewBox="0 0 87.3 78" aria-hidden>
      <path d="m6.6 66.85 3.85 6.65c.8 1.4 1.95 2.5 3.3 3.3l13.75-23.8h-27.5c0 1.55.4 3.1 1.2 4.5z" fill="#0066da" />
      <path d="m43.65 25-13.75-23.8c-1.35.8-2.5 1.9-3.3 3.3l-25.4 44a9.06 9.06 0 0 0 -1.2 4.5h27.5z" fill="#00ac47" />
      <path d="m73.55 76.8c1.35-.8 2.5-1.9 3.3-3.3l1.6-2.75 7.65-13.25c.8-1.4 1.2-2.95 1.2-4.5h-27.5l5.85 11.5z" fill="#ea4335" />
      <path d="m43.65 25 13.75-23.8c-1.35-.8-2.9-1.2-4.5-1.2h-18.5c-1.6 0-3.15.45-4.5 1.2z" fill="#00832d" />
      <path d="m59.8 53h-32.3l-13.75 23.8c1.35.8 2.9 1.2 4.5 1.2h50.8c1.6 0 3.15-.45 4.5-1.2z" fill="#2684fc" />
      <path d="m73.4 26.5-12.7-22c-.8-1.4-1.95-2.5-3.3-3.3l-13.75 23.8 16.15 28h27.45c0-1.55-.4-3.1-1.2-4.5z" fill="#ffba00" />
    </svg>
  )
}

function SharedLinks({ shares }: { shares: DriveShare[] }) {
  const [copied, setCopied] = useState<string | null>(null)
  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-[13px] font-semibold text-ink-soft">Shared links</p>
      {shares.slice(0, 5).map((s) => (
        <div key={s.fileId} className="flex items-center gap-2 rounded-xl border border-line px-3 py-2">
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] text-ink">{s.name}</p>
            <p className="text-[11px] text-ink-faint">
              {new Date(s.createdAt).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}
              {!s.public && " · private"}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              navigator.clipboard?.writeText(s.url)
              setCopied(s.fileId)
              setTimeout(() => setCopied(null), 1500)
            }}
            className="h-7 rounded-lg bg-fill px-2.5 text-[12px] font-semibold text-ink hover:bg-fill-hover"
          >
            {copied === s.fileId ? "Copied" : "Copy"}
          </button>
          <a
            href={s.url}
            target="_blank"
            rel="noreferrer"
            aria-label="Open in Google Drive"
            className="grid h-7 w-7 place-items-center rounded-lg text-ink-faint hover:bg-fill hover:text-ink"
          >
            <ExternalLink size={13} />
          </a>
        </div>
      ))}
    </div>
  )
}
