import { useState } from "react"
import { CloudUpload, FolderOpen, LibraryBig, Save, Share } from "lucide-react"
import { useEditor } from "../model/store"
import { useEditorCtx } from "./context"
import { saveProjectAs } from "./actions"
import { toast } from "./toast"
import { Logo } from "./Logo"
import { ThemeToggle } from "./ThemeToggle"

function BarButton({
  icon,
  children,
  onClick,
  disabled,
  title,
}: {
  icon: React.ReactNode
  children: React.ReactNode
  onClick?: () => void
  disabled?: boolean
  title?: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      className="flex h-9 items-center gap-2 rounded-xl px-3 text-[14px] font-medium whitespace-nowrap text-ink-soft transition-colors hover:bg-fill hover:text-ink disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:bg-transparent"
    >
      {icon}
      <span className="hidden lg:inline">{children}</span>
    </button>
  )
}

export function TopBar() {
  const project = useEditor((s) => s.project)
  const edit = useEditor((s) => s.edit)
  const setPanel = useEditor((s) => s.setPanel)
  const { openFile, openLibrary } = useEditorCtx()
  const [saving, setSaving] = useState(false)

  return (
    <header className="flex h-[60px] shrink-0 items-center gap-2 border-b border-line bg-surface px-4">
      <div className="flex items-center gap-3 pr-2">
        <Logo />
        <input
          aria-label="Project name"
          value={project?.name ?? ""}
          disabled={!project}
          onChange={(e) =>
            edit((p) => ({ ...p, name: e.target.value }), { silent: true })
          }
          className="w-44 truncate rounded-lg px-2 py-1 text-[15px] font-semibold text-ink outline-none hover:bg-fill focus:bg-fill focus:ring-2 focus:ring-brand/30"
        />
      </div>
      <div className="h-6 w-px bg-line" />
      <nav className="flex items-center gap-0.5">
        <BarButton
          icon={<LibraryBig size={17} />}
          onClick={openLibrary}
          title="Recordings and projects saved in this browser"
        >
          Load a recording
        </BarButton>
        <BarButton
          icon={<FolderOpen size={17} />}
          onClick={openFile}
          title="Open a video or a .camzu project"
        >
          Open a file
        </BarButton>
        <BarButton
          icon={<Save size={17} />}
          disabled={!project || saving}
          title="Download a portable .camzu project file with media and edits"
          onClick={async () => {
            if (!project) return
            setSaving(true)
            try {
              if (await saveProjectAs(project)) toast("Project saved")
            } catch (e) {
              toast((e as Error).message, "error")
            } finally {
              setSaving(false)
            }
          }}
        >
          {saving ? "Saving…" : "Save project as"}
        </BarButton>
        <BarButton
          icon={<CloudUpload size={17} />}
          disabled={!project}
          onClick={() => setPanel("export")}
          title="Share via Google Drive — export, upload to your Drive and get a link"
        >
          Upload to cloud
        </BarButton>
      </nav>
      <div className="ml-auto flex items-center gap-2">
        <ThemeToggle />
        <span className="hidden items-center gap-1.5 rounded-full bg-fill px-2.5 py-1 text-[12px] font-medium text-ink-soft xl:flex">
          <span className="h-1.5 w-1.5 rounded-full bg-brand" /> Saved
          locally
        </span>
        <button
          type="button"
          disabled={!project}
          onClick={() => setPanel("export")}
          className="btn-brand flex h-10 items-center gap-2 rounded-xl px-4 text-[14px] font-bold transition-transform hover:brightness-[1.03] active:scale-[0.98] disabled:opacity-50"
        >
          <Share size={16} /> Export video
        </button>
      </div>
    </header>
  )
}
