import { useEffect, useState } from "react"
import { createRoot } from "react-dom/client"
import { CircleAlert, Monitor } from "lucide-react"
import "../src/index.css"
import "../src/editor/theme"
import type { RecOptions } from "./messages"
import { installRecorder, startRecording } from "./recorder"

// This window records the chosen screen: Chrome only allows the page that got
// the screen permission to open the stream.
installRecorder()

type Display = chrome.system.display.DisplayUnitInfo

/**
 * Full-screen recording: pick which display to capture (Screen 1, Screen 2…).
 * Chrome then asks once to confirm sharing that screen.
 */
function Screens() {
  const [displays, setDisplays] = useState<Display[]>([])
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const tabId = Number(new URLSearchParams(location.search).get("tab") ?? 0)

  useEffect(() => {
    chrome.system.display.getInfo().then((d) =>
      setDisplays([...d].sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary) || a.bounds.left - b.bounds.left)),
    )
  }, [])

  const [recording, setRecording] = useState<string | null>(null)

  const choose = async (d: Display, label: string) => {
    setBusy(d.id)
    setError(null)
    const picked = await new Promise<{ id: string; audio: boolean }>((res) =>
      chrome.desktopCapture.chooseDesktopMedia(["screen", "audio"], (id, o) =>
        res({ id, audio: !!(o as { canRequestAudioTrack?: boolean })?.canRequestAudioTrack }),
      ),
    )
    if (!picked.id) return setBusy(null)
    let stream: MediaStream | null = null
    try {
      const source = (id: string) => ({
        mandatory: { chromeMediaSource: "desktop", chromeMediaSourceId: id },
      })
      stream = await navigator.mediaDevices.getUserMedia({
        audio: picked.audio ? source(picked.id) : false,
        video: {
          mandatory: {
            ...source(picked.id).mandatory,
            maxWidth: 3840,
            maxHeight: 2160,
            maxFrameRate: 30,
          },
        },
      } as unknown as MediaStreamConstraints)
      const { options } = await chrome.storage.local.get("options")
      const opts = (options as RecOptions) ?? { mic: false, cam: false }
      const r = await chrome.runtime.sendMessage({
        type: "start-screen-picked",
        tabId,
        streamId: picked.id,
        audio: picked.audio,
        options: opts,
        display: {
          left: d.bounds.left,
          top: d.bounds.top,
          width: d.bounds.width,
          height: d.bounds.height,
        },
      })
      if (!r?.ok) throw new Error(r?.error ?? "Could not start recording")
      await startRecording({
        mode: "screen",
        audio: picked.audio,
        streamId: picked.id,
        options: opts,
        title: r.title,
        url: r.url,
        stream,
      })
      // Stopping from Chrome's "Stop sharing" bar ends the recording too.
      stream.getVideoTracks()[0]?.addEventListener("ended", () =>
        chrome.runtime.sendMessage({ type: "stop" }),
      )
      setRecording(label)
      setBusy(null)
      const win = await chrome.windows.getCurrent()
      if (win.id) chrome.windows.update(win.id, { state: "minimized" }).catch(() => {})
    } catch (e) {
      stream?.getTracks().forEach((t) => t.stop())
      setBusy(null)
      const message = (e as Error)?.message ?? String(e)
      setError(message)
      chrome.runtime.sendMessage({ type: "recording-error", message: `Could not start recording: ${message}` })
    }
  }

  if (recording)
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-5 bg-canvas px-8">
        <div className="flex items-center gap-2 text-[15px] font-semibold text-red-600">
          <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-red-500" /> Recording {recording}
        </div>
        <p className="max-w-sm text-center text-[14px] text-ink-soft">
          Keep this window open (minimized is fine) until you stop. Closing it ends the recording.
        </p>
        <button
          type="button"
          onClick={() => chrome.runtime.sendMessage({ type: "stop" })}
          className="h-11 rounded-xl bg-red-500 px-6 text-[15px] font-bold text-white hover:bg-red-600"
        >
          Stop recording
        </button>
      </div>
    )

  return (
    <div className="flex min-h-screen flex-col items-center bg-canvas px-8 py-14">
      <h1 className="text-center text-[34px] font-bold tracking-tight text-ink">
        Choose the screen you want to record
      </h1>
      <p className="mt-2 text-center text-[17px] text-ink-soft">
        The recording crop is automatic and can be adjusted after the recording is complete.
      </p>
      <div className="mt-12 flex flex-wrap justify-center gap-8">
        {displays.map((d, i) => {
          const ar = d.bounds.width / d.bounds.height
          return (
            <button
              key={d.id}
              type="button"
              disabled={!!busy}
              onClick={() => choose(d, `Screen ${i + 1}`)}
              className="group w-[360px] rounded-[22px] bg-surface p-3 text-left shadow-[0_1px_2px_rgba(15,23,42,0.06),0_8px_28px_rgba(15,23,42,0.07)] ring-1 ring-black/5 dark:ring-white/10 transition-all hover:-translate-y-0.5 hover:ring-2 hover:ring-brand disabled:opacity-60"
            >
              <div className="grid aspect-[16/10] place-items-center rounded-[14px] bg-fill">
                <div
                  className="relative overflow-hidden rounded-lg bg-gradient-to-br from-[#334155] via-[#475569] to-[#1e293b] shadow-inner"
                  style={ar >= 1.6 ? { width: "88%", aspectRatio: String(ar) } : { height: "86%", aspectRatio: String(ar) }}
                >
                  <div className="absolute inset-x-0 top-0 h-[7%] bg-black/30" />
                  <div className="absolute inset-0 grid place-items-center">
                    <div className="flex flex-col items-center gap-1 text-white/85">
                      <Monitor size={26} strokeWidth={1.6} />
                      <span className="font-mono text-[11px] text-white/65">
                        {d.bounds.width} × {d.bounds.height}
                      </span>
                    </div>
                  </div>
                  {busy === d.id && (
                    <div className="absolute inset-0 grid place-items-center bg-black/40 text-[13px] font-semibold text-white">
                      Waiting for Chrome…
                    </div>
                  )}
                </div>
              </div>
              <div className="flex items-baseline gap-2 px-2 pt-3 pb-1">
                <span className="text-[17px] font-semibold text-ink">Screen {i + 1}</span>
                <span className="truncate text-[16px] text-ink-soft">{d.name || (d.isInternal ? "Built-in Display" : "External display")}</span>
                {d.isPrimary && (
                  <span className="ml-auto rounded-full bg-brand-soft px-2 py-0.5 text-[11px] font-semibold text-brand">Primary</span>
                )}
              </div>
            </button>
          )
        })}
      </div>
      <p className="mt-10 max-w-md text-center text-[13px] text-ink-faint">
        After you pick a screen, Chrome asks once to confirm sharing it. Choose the same screen there
        and tick “Share system audio” to include sound. This window then minimizes and keeps
        recording until you press Stop.
      </p>
      {error && (
        <div className="mt-4 flex gap-2 rounded-xl bg-red-50 dark:bg-red-500/10 p-3 text-[13px] text-red-700 dark:text-red-300">
          <CircleAlert size={15} className="mt-0.5 shrink-0" /> {error}
        </div>
      )}
    </div>
  )
}

createRoot(document.getElementById("root")!).render(<Screens />)
