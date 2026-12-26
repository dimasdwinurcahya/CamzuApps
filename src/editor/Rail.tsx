import {
  Captions,
  AudioLines,
  CircleHelp,
  Crop,
  FileVideo,
  Share,
  SlidersHorizontal,
  Webcam,
  ZoomIn,
} from "lucide-react"
import { useEditor, type PanelId } from "../model/store"
import { cx } from "./ui"

const ITEMS: { id: PanelId; label: string; icon: typeof Crop }[] = [
  { id: "style", label: "Style", icon: SlidersHorizontal },
  { id: "export", label: "Export", icon: Share },
  { id: "zoom", label: "Zoom", icon: ZoomIn },
  { id: "crop", label: "Crop & frame", icon: Crop },
  { id: "audio", label: "Audio", icon: AudioLines },
  { id: "camera", label: "Camera", icon: Webcam },
  { id: "captions", label: "Captions", icon: Captions },
  { id: "raw", label: "Raw files", icon: FileVideo },
  { id: "help", label: "Help", icon: CircleHelp },
]

export function Rail() {
  const panel = useEditor((s) => s.panel)
  const setPanel = useEditor((s) => s.setPanel)
  return (
    <nav
      aria-label="Editor panels"
      className="flex flex-col gap-1 self-start rounded-[22px] border border-line bg-surface p-1.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
    >
      {ITEMS.map(({ id, label, icon: Icon }) => (
        <button
          key={id}
          type="button"
          title={label}
          aria-label={label}
          aria-current={panel === id}
          onClick={() => setPanel(id)}
          className={cx(
            "group relative grid h-11 w-11 place-items-center rounded-2xl transition-colors focus-visible:ring-4 focus-visible:ring-brand/30 focus-visible:outline-none",
            panel === id
              ? "border border-line bg-brand-soft text-brand-ink"
              : "text-ink-soft hover:bg-fill hover:text-ink",
          )}
        >
          <Icon size={20} strokeWidth={1.8} />
          <span className="pointer-events-none absolute right-full mr-2 rounded-md bg-ink px-2 py-1 text-xs font-medium whitespace-nowrap text-surface opacity-0 transition-opacity group-hover:opacity-100">
            {label}
          </span>
        </button>
      ))}
    </nav>
  )
}
