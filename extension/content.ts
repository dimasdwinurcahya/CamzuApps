/**
 * Content script: logs pointer and keyboard activity while the tab is being
 * recorded. Must stay import-free so it bundles to a classic script.
 */
import type { RawEvent } from "./messages"

type W = Window & { __cursorful?: boolean }

if (!(window as W).__cursorful) {
  ;(window as W).__cursorful = true
  let recording = false
  let buf: RawEvent[] = []
  let lastMove = 0
  const now = () => performance.timeOrigin + performance.now()

  const send = (msg: unknown, cb?: (r: unknown) => void) => {
    try {
      chrome.runtime.sendMessage(msg, (r) => {
        void chrome.runtime.lastError
        cb?.(r)
      })
    } catch {
      recording = false // extension was reloaded; this script is orphaned
    }
  }

  send({ type: "cf-hello" }, (r) => {
    recording = !!(r as { recording?: boolean } | undefined)?.recording
  })
  chrome.runtime.onMessage.addListener((m: { type?: string; on?: boolean }) => {
    if (m?.type === "cf-recording") {
      recording = !!m.on
      if (!recording) flush()
    }
  })

  const push = (ev: RawEvent) => {
    if (recording) buf.push(ev)
  }
  const pos = (e: MouseEvent) => ({
    x: e.clientX / innerWidth,
    y: e.clientY / innerHeight,
    sx: e.screenX,
    sy: e.screenY,
  })

  addEventListener(
    "pointermove",
    (e) => {
      const t = now()
      if (t - lastMove < 12) return
      lastMove = t
      push({ e: t, ...pos(e), type: "move" })
    },
    { capture: true, passive: true },
  )
  addEventListener(
    "pointerdown",
    (e) => push({ e: now(), ...pos(e), type: "down" }),
    { capture: true, passive: true },
  )
  addEventListener(
    "pointerup",
    (e) => push({ e: now(), ...pos(e), type: "up" }),
    { capture: true, passive: true },
  )
  addEventListener(
    "keydown",
    (e) => {
      if (e.repeat) return
      const target = e.target as HTMLInputElement | null
      const secret = target?.type === "password"
      const mods = [
        e.metaKey && "⌘",
        e.ctrlKey && "Ctrl",
        e.altKey && "Alt",
        e.shiftKey && e.key.length > 1 && "⇧",
      ].filter(Boolean)
      const key = secret
        ? "•"
        : [...mods, e.key.length === 1 ? e.key.toUpperCase() : e.key].join("+")
      push({ e: now(), x: -1, y: -1, type: "key", key })
    },
    { capture: true, passive: true },
  )

  function flush() {
    if (!buf.length) return
    const events = buf
    buf = []
    send({ type: "cf-events", events, vw: innerWidth, vh: innerHeight })
  }
  setInterval(flush, 250)
  addEventListener("pagehide", flush)
}
