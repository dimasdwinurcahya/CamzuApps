import { useState } from "react"
import { CircleAlert, Copy, Download, ExternalLink, RotateCw, X } from "lucide-react"
import { useExportJob } from "../export/job"
import { downloadBlob } from "../storage/projectFile"

export function ExportDialog() {
  const job = useExportJob()
  const [copied, setCopied] = useState(false)
  if (job.status === "idle") return null
  const drive = job.target === "drive"
  const pct = Math.round(job.progress * 100)
  const elapsed = (performance.now() - job.startedAt) / 1000
  const eta =
    job.progress > 0.05 ? (elapsed / job.progress) * (1 - job.progress) : null
  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-[#0b0d12]/40 p-6 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Export"
    >
      <div className="w-full max-w-[460px] rounded-[28px] bg-surface p-7 shadow-[0_30px_80px_-20px_rgba(15,23,42,0.45)]">
        <div className="mb-5 flex items-start justify-between">
          <h2 className="text-[20px] font-bold tracking-tight">
            {job.status === "running"
              ? drive
                ? "Sharing to Google Drive…"
                : "Exporting…"
              : job.status === "done"
                ? drive
                  ? "Link ready"
                  : "Export complete"
                : drive
                  ? "Sharing failed"
                  : "Export failed"}
          </h2>
          {job.status !== "running" && (
            <button
              type="button"
              aria-label="Close"
              onClick={job.dismiss}
              className="grid h-8 w-8 place-items-center rounded-full bg-fill text-ink-soft hover:text-ink"
            >
              <X size={16} />
            </button>
          )}
        </div>
        {job.status === "running" && (
          <>
            <div className="h-3 overflow-hidden rounded-full bg-fill">
              <div
                className="h-full rounded-full bg-brand transition-[width] duration-200"
                style={{ width: `${pct}%` }}
              />
            </div>
            <div className="mt-3 flex justify-between text-[13px] text-ink-soft">
              <span className="truncate pr-3">{job.phase}</span>
              <span className="font-mono tabular-nums">
                {pct}%{eta !== null && ` · ~${Math.ceil(eta)}s`}
              </span>
            </div>
            <p className="mt-4 text-xs text-ink-faint">
              Keep this tab open and visible — background tabs render more
              slowly.
            </p>
            <button
              type="button"
              onClick={job.cancel}
              className="mt-5 h-10 w-full rounded-xl border border-line text-[14px] font-semibold text-ink hover:bg-fill"
            >
              Cancel
            </button>
          </>
        )}
        {job.status === "done" && job.result && (
          <>
            <div className="overflow-hidden rounded-2xl border border-line bg-[#0b0d12]">
              {job.result.blob.type === "image/gif" ? (
                <img
                  src={job.result.url}
                  alt="Exported GIF"
                  className="mx-auto max-h-64"
                />
              ) : (
                <video
                  src={job.result.url}
                  controls
                  className="max-h-64 w-full"
                />
              )}
            </div>
            <p className="mt-3 text-[13px] text-ink-soft">
              {job.result.filename} · {job.result.width}×{job.result.height} ·{" "}
              {(job.result.blob.size / 1e6).toFixed(1)} MB
            </p>
            {job.share && (
              <div className="mt-4 flex flex-col gap-2">
                <div className="flex items-center gap-2 rounded-xl border border-line bg-fill p-1.5 pl-3">
                  <input
                    readOnly
                    aria-label="Share link"
                    value={job.share.url}
                    onFocus={(e) => e.currentTarget.select()}
                    className="min-w-0 flex-1 bg-transparent font-mono text-[12.5px] text-ink outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(job.share!.url)
                      setCopied(true)
                      setTimeout(() => setCopied(false), 1500)
                    }}
                    className="btn-brand flex h-9 items-center gap-1.5 rounded-lg px-3 text-[13px] font-bold"
                  >
                    <Copy size={14} /> {copied ? "Copied" : "Copy link"}
                  </button>
                  <a
                    href={job.share.url}
                    target="_blank"
                    rel="noreferrer"
                    className="flex h-9 items-center gap-1.5 rounded-lg bg-surface px-3 text-[13px] font-semibold text-ink ring-1 ring-line hover:bg-fill"
                  >
                    <ExternalLink size={14} /> Open
                  </a>
                </div>
                <p className="text-xs leading-relaxed text-ink-faint">
                  {job.share.public
                    ? "Anyone with the link can watch. The link was copied to your clipboard."
                    : "Uploaded, but your Google account doesn't allow public links — share it from Google Drive instead."}{" "}
                  Google Drive may need a few minutes to process the video before it plays.
                </p>
              </div>
            )}
            <button
              type="button"
              onClick={() =>
                downloadBlob(job.result!.blob, job.result!.filename)
              }
              className={drive ? "mt-4 flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-line text-[14px] font-semibold text-ink hover:bg-fill" : "btn-brand mt-5 flex h-11 w-full items-center justify-center gap-2 rounded-xl text-[15px] font-bold"}
            >
              <Download size={16} /> {drive ? "Download a copy" : "Download again"}
            </button>
          </>
        )}
        {job.status === "error" && (
          <div className="flex gap-3 rounded-2xl bg-red-50 dark:bg-red-500/10 p-4 text-[14px] text-red-700 dark:text-red-300">
            <CircleAlert size={18} className="mt-0.5 shrink-0" />
            <span>{job.error}</span>
          </div>
        )}
        {job.status === "error" && job.pendingUpload && (
          <div className="mt-4 flex gap-2">
            <button
              type="button"
              onClick={job.retryUpload}
              className="btn-brand flex h-10 flex-1 items-center justify-center gap-2 rounded-xl text-[14px] font-bold"
            >
              <RotateCw size={15} /> Retry upload
            </button>
            <button
              type="button"
              onClick={() => downloadBlob(job.pendingUpload!.blob, job.pendingUpload!.filename)}
              className="flex h-10 flex-1 items-center justify-center gap-2 rounded-xl border border-line text-[14px] font-semibold text-ink hover:bg-fill"
            >
              <Download size={15} /> Download instead
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
