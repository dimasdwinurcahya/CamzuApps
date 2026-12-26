import { useEffect } from "react"
import { Editor } from "./editor/Editor"
import {
  LAST_KEY,
  openDemo,
  openRecording,
  openStoredProject,
} from "./editor/actions"
import { getProject } from "./storage/idb"
import { useEditor } from "./model/store"
import { toast } from "./editor/toast"
import { MobileNotice, useIsMobile } from "./editor/MobileNotice"

/**
 * Boot order: a fresh recording handed over by the extension (?recording=id),
 * then the last project opened in this browser, then the built-in demo.
 */
async function boot() {
  const params = new URLSearchParams(location.search)
  const rec = params.get("recording")
  if (rec) {
    history.replaceState(null, "", location.pathname)
    try {
      await openRecording(rec)
      const p = useEditor.getState().project
      const clicks = p?.events.filter((e) => e.type === "down").length ?? 0
      if (p && p.events.length === 0)
        toast(
          "No cursor activity was captured, so auto zoom and cursor follow can't work. Reload the page you are recording (or the extension) and record again.",
          "error",
        )
      else if (p && clicks > 0 && p.zoom.segments.length === 0)
        toast(
          `${clicks} click${clicks === 1 ? "" : "s"} recorded, but none were 2+ clicks within 3 s in the same area — no auto zoom was added.`,
        )
      return
    } catch (e) {
      toast((e as Error).message, "error")
    }
  }
  try {
    const last = localStorage.getItem(LAST_KEY)
    const p = last ? await getProject(last) : undefined
    if (p) return await openStoredProject(p)
  } catch {
    /* fall through to demo */
  }
  await openDemo()
}

export default function App() {
  const mobile = useIsMobile()
  useEffect(() => {
    boot()
  }, [])
  // The editor needs desktop width; phones get a notice instead.
  return mobile ? <MobileNotice /> : <Editor />
}
