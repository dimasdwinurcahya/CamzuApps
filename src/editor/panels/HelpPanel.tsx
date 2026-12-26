import { Download } from "lucide-react"
import { useEditorCtx } from "../context"
import { Section } from "../ui"

const SHORTCUTS: [string, string][] = [
  ["Space", "Play / pause"],
  ["← →", "Previous / next frame"],
  ["⇧ ← →", "Jump 1 second"],
  ["S", "Split segment at playhead"],
  ["C", "Cut 1s at playhead"],
  ["Z", "Add zoom segment"],
  ["⌫", "Delete selection"],
  ["⌘Z / ⇧⌘Z", "Undo / redo"],
  ["⌘ + scroll", "Zoom timeline"],
]

export function HelpPanel() {
  const { isExtension } = useEditorCtx()
  return (
    <>
      <Section title={isExtension ? "Recording" : "Get the Chrome extension"}>
        {isExtension ? (
          <p className="text-[13px] leading-relaxed text-ink-soft">
            Open any website, click the Camzu icon in the toolbar, choose
            mic and camera, then <b>Start recording</b>. The editor opens
            automatically when you stop.
          </p>
        ) : (
          <>
            <a
              href={`${import.meta.env.BASE_URL}camzu-extension.zip`}
              download
              className="btn-brand flex h-10 items-center justify-center gap-2 rounded-xl text-[14px] font-bold"
            >
              <Download size={16} /> Download extension (.zip)
            </a>
            <ol className="flex list-decimal flex-col gap-2 pl-4 text-[13px] leading-relaxed text-ink-soft marker:font-semibold marker:text-ink">
              <li>
                Unzip it into a folder (or run{" "}
                <code className="rounded bg-fill px-1 font-mono text-[12px]">
                  pnpm build:extension
                </code>{" "}
                and use{" "}
                <code className="rounded bg-fill px-1 font-mono text-[12px]">
                  dist/extension
                </code>
                ).
              </li>
              <li>
                Open{" "}
                <code className="rounded bg-fill px-1 font-mono text-[12px]">
                  chrome://extensions
                </code>{" "}
                and turn on Developer mode.
              </li>
              <li>
                Click <b>Load unpacked</b> and pick that folder.
              </li>
              <li>
                Pin Camzu, open any site and press Start recording. The
                bundled editor opens when you stop.
              </li>
            </ol>
          </>
        )}
      </Section>
      <Section title="Keyboard shortcuts">
        <dl className="flex flex-col gap-2">
          {SHORTCUTS.map(([k, v]) => (
            <div
              key={k}
              className="flex items-center justify-between text-[13px]"
            >
              <dt className="text-ink-soft">{v}</dt>
              <dd>
                <kbd className="rounded-md border border-line bg-fill px-1.5 py-0.5 font-mono text-[11px] text-ink">
                  {k}
                </kbd>
              </dd>
            </div>
          ))}
        </dl>
      </Section>
      <Section title="Privacy">
        <p className="text-[13px] leading-relaxed text-ink-soft">
          No account, no server. Recordings and projects live in this
          browser&apos;s storage (IndexedDB). Use <b>Save project as</b> to keep
          a portable copy.
        </p>
      </Section>
    </>
  )
}
