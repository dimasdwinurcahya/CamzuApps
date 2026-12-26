import { FileJson, Save } from 'lucide-react'
import { useEditor } from '../../model/store'
import { useEditorCtx } from '../context'
import { downloadBlob, safeFilename } from '../../storage/projectFile'

const ext = (b: Blob) => (b.type.includes('mp4') ? 'mp4' : b.type.includes('quicktime') ? 'mov' : 'webm')

export function RawFilesPanel() {
  const p = useEditor((s) => s.project)!
  const { media } = useEditorCtx()
  const name = safeFilename(p.name)
  const items = [
    { label: 'Screen', blob: media.screenBlob, file: `${name}-screen` },
    { label: 'Webcam', blob: media.webcamBlob, file: `${name}-webcam` },
    { label: 'Microphone', blob: media.micBlob, file: `${name}-mic` },
  ].filter((i) => i.blob)
  return (
    <div className="flex flex-col gap-3 px-6 pt-2 pb-6">
      <p className="text-[15px] leading-relaxed text-ink-soft">These are the raw video files of your recording.</p>
      {items.length === 0 && (
        <p className="text-[13px] text-ink-faint">The demo project is generated on the fly and has no raw media files.</p>
      )}
      {items.map(({ label, blob, file }) => (
        <button
          key={label}
          type="button"
          onClick={() => downloadBlob(blob!, `${file}.${ext(blob!)}`)}
          className="flex h-12 items-center justify-center gap-2 rounded-2xl border border-line bg-surface text-[15px] font-bold text-ink shadow-[0_1px_2px_rgba(15,23,42,0.04)] hover:bg-canvas"
        >
          <Save size={16} className="text-ink-soft" /> {label}
          <span className="text-xs font-medium text-ink-faint">{(blob!.size / 1e6).toFixed(1)} MB</span>
        </button>
      ))}
      {p.events.length > 0 && (
        <button
          type="button"
          onClick={() => downloadBlob(new Blob([JSON.stringify(p.events)], { type: 'application/json' }), `${name}-events.json`)}
          className="flex h-12 items-center justify-center gap-2 rounded-2xl border border-line bg-surface text-[15px] font-bold text-ink shadow-[0_1px_2px_rgba(15,23,42,0.04)] hover:bg-canvas"
        >
          <FileJson size={16} className="text-ink-soft" /> Cursor events
          <span className="text-xs font-medium text-ink-faint">{p.events.length.toLocaleString()}</span>
        </button>
      )}
    </div>
  )
}
