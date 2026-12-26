import { useState, useSyncExternalStore } from "react"
import { Check, Copy, Monitor, MousePointerClick, Film } from "lucide-react"
import { Logo } from "./Logo"
import { ThemeToggle } from "./ThemeToggle"

const QUERY = "(max-width: 767px)"

/** True below the 768px desktop breakpoint. */
export function useIsMobile() {
  return useSyncExternalStore(
    (cb) => {
      const mq = matchMedia(QUERY)
      mq.addEventListener("change", cb)
      return () => mq.removeEventListener("change", cb)
    },
    () => matchMedia(QUERY).matches,
  )
}

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    // Fallback for browsers without async clipboard access.
    const ta = document.createElement("textarea")
    ta.value = text
    ta.setAttribute("readonly", "")
    ta.style.position = "fixed"
    ta.style.opacity = "0"
    document.body.appendChild(ta)
    ta.select()
    const ok = document.execCommand("copy")
    ta.remove()
    return ok
  }
}

const POINTS = [
  { icon: Monitor, text: "Screen recording needs the Chrome extension on a desktop browser" },
  { icon: Film, text: "4K timeline editing and local export need a larger screen" },
  { icon: MousePointerClick, text: "Precise trimming and zoom editing work best with a mouse or trackpad" },
]

/** Shown instead of the editor on phone-sized viewports. */
export function MobileNotice() {
  const [copied, setCopied] = useState(false)
  const url = location.origin + location.pathname

  const copy = async () => {
    if (await copyText(url)) {
      setCopied(true)
      setTimeout(() => setCopied(false), 2200)
    }
  }

  return (
    <div className="relative flex min-h-full flex-col items-center justify-center overflow-hidden bg-canvas px-6 py-12">
      <div
        aria-hidden
        className="pointer-events-none absolute -top-40 left-1/2 h-80 w-[36rem] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,rgba(24,24,27,0.08),transparent)] dark:bg-[radial-gradient(closest-side,rgba(255,255,255,0.07),transparent)]"
      />
      <ThemeToggle className="absolute top-4 right-4" />

      <main className="relative flex w-full max-w-[360px] flex-col items-center text-center">
        <Logo size={64} />
        <p className="mt-5 text-[13px] font-semibold tracking-[0.14em] text-ink-faint uppercase">
          Camzu
        </p>
        <h1 className="mt-2 text-[26px] leading-[1.15] font-bold tracking-tight text-balance text-ink">
          Made for desktop browsers
        </h1>
        <p className="mt-3 text-[15px] leading-relaxed text-pretty text-ink-soft">
          Open Camzu on a laptop or desktop computer to record and edit your videos.
        </p>

        <ul className="mt-7 flex w-full flex-col gap-2.5 rounded-2xl border border-line bg-surface p-4 text-left">
          {POINTS.map(({ icon: Icon, text }) => (
            <li key={text} className="flex items-start gap-3 text-[14px] leading-snug text-ink">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-fill text-ink-soft">
                <Icon size={16} />
              </span>
              <span className="pt-1.5">{text}</span>
            </li>
          ))}
        </ul>

        <button
          type="button"
          onClick={copy}
          className="btn-brand mt-6 flex h-12 w-full items-center justify-center gap-2 rounded-2xl text-[15px] font-bold transition-transform active:scale-[0.98]"
        >
          {copied ? <Check size={17} /> : <Copy size={17} />}
          {copied ? "Link copied" : "Copy link for desktop"}
        </button>
        <p className="mt-3 h-5 max-w-full truncate font-mono text-[12px] text-ink-faint" aria-live="polite">
          {copied ? "Paste it into a browser on your computer" : url.replace(/^https?:\/\//, "")}
        </p>
      </main>
    </div>
  )
}
