import { useState } from "react"
import { createRoot } from "react-dom/client"
import { CircleCheck, CircleAlert } from "lucide-react"
import "../src/index.css"
import "../src/editor/theme"
import { Logo } from "../src/editor/Logo"

/**
 * The offscreen recorder can't show permission prompts, so mic/camera access
 * is granted once here for the extension's origin.
 */
function Setup() {
  const [state, setState] = useState<"idle" | "ok" | "error">("idle")
  const [msg, setMsg] = useState("")
  const ask = async () => {
    const { options } = await chrome.storage.local.get("options")
    const o = options as { mic?: boolean; cam?: boolean } ?? {
      mic: true,
      cam: true,
    }
    try {
      const s = await navigator.mediaDevices.getUserMedia({
        audio: o.mic !== false,
        video: !!o.cam,
      })
      s.getTracks().forEach((t) => t.stop())
      setState("ok")
    } catch (e) {
      setState("error")
      setMsg((e as Error).message)
    }
  }
  return (
    <div className="grid min-h-full place-items-center p-6">
      <div className="flex w-full max-w-md flex-col items-center gap-4 rounded-[28px] bg-surface p-8 text-center shadow-[0_30px_80px_-20px_rgba(15,23,42,0.25)]">
        <Logo size={44} />
        <h1 className="text-[22px] font-bold tracking-tight">
          Allow microphone & camera
        </h1>
        <p className="text-[14px] leading-relaxed text-ink-soft">
          Camzu records locally. Chrome asks once for permission so the
          recorder can use your mic and camera in the background.
        </p>
        {state === "ok" ? (
          <div className="flex items-center gap-2 rounded-xl bg-brand-soft px-4 py-3 text-[14px] font-semibold text-brand-ink">
            <CircleCheck size={18} /> Done — close this tab and start recording.
          </div>
        ) : (
          <button
            type="button"
            onClick={ask}
            className="btn-brand h-12 w-full rounded-2xl text-[15px] font-bold"
          >
            Grant access
          </button>
        )}
        {state === "error" && (
          <div className="flex gap-2 rounded-xl bg-red-50 dark:bg-red-500/10 p-3 text-left text-[13px] text-red-700 dark:text-red-300">
            <CircleAlert size={16} className="mt-0.5 shrink-0" />
            <span>
              {msg}. If you blocked it before, click the lock icon in the
              address bar and allow access.
            </span>
          </div>
        )}
      </div>
    </div>
  )
}

createRoot(document.getElementById("root")!).render(<Setup />)
