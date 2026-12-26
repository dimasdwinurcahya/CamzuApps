import { useEffect, useState } from "react"
import { createRoot } from "react-dom/client"
import {
  AppWindow,
  Camera,
  CircleAlert,
  ExternalLink,
  Mic,
  Monitor,
  Square,
} from "lucide-react"
import "../src/index.css"
import "../src/editor/theme"
import { Logo } from "../src/editor/Logo"
import { ThemeToggle } from "../src/editor/ThemeToggle"
import { Toggle } from "../src/editor/ui"
import { RESTRICTED, type RecOptions, type RecState } from "./messages"

type Perm = "granted" | "denied" | "prompt" | "unknown"

async function permission(name: "microphone" | "camera"): Promise<Perm> {
  try {
    const s = await navigator.permissions.query({
      name: name as PermissionName,
    })
    return s.state as Perm
  } catch {
    return "unknown"
  }
}

function Popup() {
  const [tab, setTab] = useState<chrome.tabs.Tab | null>(null)
  const [rec, setRec] = useState<RecState | null>(null)
  const [opts, setOpts] = useState<RecOptions>({ mic: true, cam: false })
  const [perms, setPerms] = useState<{ mic: Perm; cam: Perm }>({
    mic: "unknown",
    cam: "unknown",
  })
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [, tick] = useState(0)

  useEffect(() => {
    chrome.tabs
      .query({ active: true, currentWindow: true })
      .then(([t]) => setTab(t ?? null))
    chrome.storage.local
      .get("options")
      .then(({ options }) => options && setOpts(options as RecOptions))
    Promise.all([permission("microphone"), permission("camera")]).then(
      ([mic, cam]) => setPerms({ mic, cam }),
    )
    const poll = () =>
      chrome.runtime
        .sendMessage({ type: "status" })
        .then((r: { rec: RecState | null; lastError?: string }) => {
          setRec(r?.rec ?? null)
          if (r?.lastError) setError(r.lastError)
        })
    poll()
    const i = setInterval(() => {
      poll()
      tick((n) => n + 1)
    }, 500)
    return () => clearInterval(i)
  }, [])

  const setOpt = (patch: Partial<RecOptions>) => {
    const next = { ...opts, ...patch }
    setOpts(next)
    chrome.storage.local.set({ options: next })
  }

  const needsSetup =
    (opts.mic && perms.mic !== "granted") ||
    (opts.cam && perms.cam !== "granted")
  const restricted =
    opts.target !== "screen" && (!tab?.url || RESTRICTED.test(tab.url))

  const startRec = async () => {
    if (!tab?.id) return
    setBusy(true)
    setError(null)
    try {
      if (opts.target === "screen") {
        // Opens our "Choose the screen" page (Screen 1, Screen 2, ...).
        const r = await chrome.runtime.sendMessage({
          type: "start-screen",
          tabId: tab.id,
          options: opts,
        })
        if (!r?.ok) throw new Error(r?.error ?? "Could not start recording")
        if (r.started) window.close()
        return
      }
      const streamId = await chrome.tabCapture.getMediaStreamId({
        targetTabId: tab.id,
      })
      const r = await chrome.runtime.sendMessage({
        type: "start",
        tabId: tab.id,
        streamId,
        options: opts,
      })
      if (!r?.ok) throw new Error(r?.error ?? "Could not start recording")
      window.close()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const elapsed = rec ? Math.max(0, (Date.now() - rec.startedAt) / 1000) : 0
  const mm = String(Math.floor(elapsed / 60)).padStart(2, "0")
  const ss = String(Math.floor(elapsed % 60)).padStart(2, "0")
  let host = ""
  try {
    host = tab?.url ? new URL(tab.url).host : ""
  } catch {
    /* ignore */
  }

  return (
    <div className="flex w-[320px] flex-col gap-4 bg-surface p-5">
      <div className="flex items-center gap-2.5">
        <Logo size={30} />
        <div>
          <p className="text-[15px] leading-tight font-bold">Camzu</p>
          <p className="text-[12px] text-ink-faint">
            Offline edition · nothing leaves your device
          </p>
        </div>
        <ThemeToggle className="ml-auto" />
      </div>

      {rec ? (
        <div className="flex flex-col items-center gap-3 rounded-2xl bg-red-50 px-4 py-5 dark:bg-red-500/10">
          <div className="flex items-center gap-2 text-[13px] font-semibold text-red-600">
            <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-red-500" />
            {rec.phase === "saving"
              ? "Saving…"
              : rec.phase === "starting"
                ? "Starting…"
                : "Recording"}
          </div>
          <p className="font-mono text-[32px] font-medium text-ink tabular-nums">
            {mm}:{ss}
          </p>
          <button
            type="button"
            disabled={rec.phase === "saving"}
            onClick={() => chrome.runtime.sendMessage({ type: "stop" })}
            className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-red-500 text-[15px] font-bold text-white hover:bg-red-600 disabled:opacity-60"
          >
            <Square size={14} fill="currentColor" /> Stop recording
          </button>
        </div>
      ) : (
        <>
          <div className="flex rounded-xl bg-fill p-1" role="tablist" aria-label="Record">
            {(
              [
                ["tab", "This tab", AppWindow],
                ["screen", "Full screen", Monitor],
              ] as const
            ).map(([v, label, Icon]) => (
              <button
                key={v}
                type="button"
                role="tab"
                aria-selected={(opts.target ?? "tab") === v}
                onClick={() => setOpt({ target: v })}
                className={`flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg text-[13px] font-semibold transition-all ${
                  (opts.target ?? "tab") === v
                    ? "bg-surface text-ink shadow-[0_1px_2px_rgba(15,23,42,0.12)]"
                    : "text-ink-soft hover:text-ink"
                }`}
              >
                <Icon size={14} /> {label}
              </button>
            ))}
          </div>
          {opts.target === "screen" ? (
            <div className="rounded-2xl bg-fill p-3 text-[12.5px] leading-snug text-ink-soft">
              Next you choose which screen to record (Screen 1, Screen 2, …);
              the whole screen is captured.
              The cursor effect follows your pointer while it is over a regular
              web page.
            </div>
          ) : (
          <div className="flex items-center gap-3 rounded-2xl bg-fill p-3">
            {tab?.favIconUrl ? (
              <img src={tab.favIconUrl} alt="" className="h-5 w-5 rounded" />
            ) : (
              <div className="h-5 w-5 rounded bg-line" />
            )}
            <div className="min-w-0">
              <p className="truncate text-[13px] font-semibold">
                {tab?.title ?? "Current tab"}
              </p>
              <p className="truncate text-[12px] text-ink-faint">
                {host || tab?.url}
              </p>
            </div>
          </div>
          )}
          <div className="flex flex-col gap-3 px-1">
            <div className="flex items-center gap-2">
              <Mic size={16} className="text-ink-soft" />
              <div className="flex-1">
                <Toggle
                  label="Microphone"
                  checked={opts.mic}
                  onChange={(mic) => setOpt({ mic })}
                />
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Camera size={16} className="text-ink-soft" />
              <div className="flex-1">
                <Toggle
                  label="Camera"
                  checked={opts.cam}
                  onChange={(cam) => setOpt({ cam })}
                />
              </div>
            </div>
          </div>
          {needsSetup && (
            <button
              type="button"
              onClick={() =>
                chrome.tabs.create({ url: chrome.runtime.getURL("setup.html") })
              }
              className="rounded-xl border border-amber-200 bg-amber-50 dark:border-amber-500/30 dark:bg-amber-500/10 px-3 py-2.5 text-left text-[12.5px] leading-snug text-amber-800 hover:bg-amber-100 dark:text-amber-200 dark:hover:bg-amber-500/20"
            >
              Chrome needs a one-time permission for the{" "}
              {opts.mic && perms.mic !== "granted" ? "microphone" : ""}
              {opts.mic &&
              perms.mic !== "granted" &&
              opts.cam &&
              perms.cam !== "granted"
                ? " and "
                : ""}
              {opts.cam && perms.cam !== "granted" ? "camera" : ""}.{" "}
              <b>Grant access →</b>
            </button>
          )}
          {restricted && (
            <p className="text-[12.5px] text-ink-soft">
              Open a regular website to record — Chrome pages and the Web Store
              can’t be captured.
            </p>
          )}
          <button
            type="button"
            disabled={restricted || busy}
            onClick={startRec}
            className="btn-brand flex h-12 items-center justify-center gap-2 rounded-2xl text-[15px] font-bold disabled:opacity-50"
          >
            <span className="h-3 w-3 rounded-full bg-red-500 ring-2 ring-white/70" />{" "}
            {busy ? "Starting…" : "Start recording"}
          </button>
          <p className="-mt-1 text-center text-[11.5px] text-ink-faint">
            Shortcut <kbd className="rounded bg-fill px-1 font-mono">Alt</kbd>+
            <kbd className="rounded bg-fill px-1 font-mono">Shift</kbd>+
            <kbd className="rounded bg-fill px-1 font-mono">R</kbd>
          </p>
        </>
      )}

      {error && (
        <div className="flex gap-2 rounded-xl bg-red-50 dark:bg-red-500/10 p-3 text-[12.5px] text-red-700 dark:text-red-300">
          <CircleAlert size={15} className="mt-0.5 shrink-0" /> {error}
        </div>
      )}

      <button
        type="button"
        onClick={() =>
          chrome.tabs.create({ url: chrome.runtime.getURL("editor.html") })
        }
        className="flex items-center justify-center gap-1.5 text-[13px] font-semibold text-ink-soft hover:text-ink"
      >
        Open editor <ExternalLink size={13} />
      </button>
    </div>
  )
}

createRoot(document.getElementById("root")!).render(<Popup />)
