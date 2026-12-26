import type {
  DisplayBounds,
  Msg,
  OffscreenMsg,
  RecOptions,
  RecState,
} from "./messages"
import { RESTRICTED } from "./messages"

const OFFSCREEN_URL = "offscreen.html"

async function getState(): Promise<RecState | null> {
  const { rec } = await chrome.storage.session.get("rec")
  return rec as RecState ?? null
}
const setState = (rec: RecState | null) => chrome.storage.session.set({ rec })

async function ensureOffscreen() {
  const contexts = await chrome.runtime.getContexts({
    contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT],
  })
  if (contexts.length) return
  await chrome.offscreen.createDocument({
    url: OFFSCREEN_URL,
    reasons: [chrome.offscreen.Reason.USER_MEDIA],
    justification: "Record the current tab, microphone and camera locally.",
  })
}

async function closeOffscreen() {
  try {
    await chrome.offscreen.closeDocument()
  } catch {
    /* already closed */
  }
}

const toOffscreen = (m: OffscreenMsg) =>
  chrome.runtime.sendMessage(m).catch(() => {})

async function setBadge(on: boolean | "err") {
  await chrome.action.setBadgeText({
    text: on === "err" ? "!" : on ? "REC" : "",
  })
  await chrome.action.setBadgeBackgroundColor({
    color: on === "err" ? "#f59e0b" : "#ef4444",
  })
}

async function notifyTab(tabId: number, on: boolean) {
  try {
    await chrome.tabs.sendMessage(tabId, { type: "cf-recording", on })
  } catch {
    /* no content script on this page */
  }
}

/** Tell every normal tab to start/stop logging pointer activity (screen mode). */
async function notifyAll(on: boolean) {
  const tabs = await chrome.tabs.query({})
  await Promise.all(
    tabs.map(async (t) => {
      if (!t.id) return
      // Tabs opened before the extension loaded have no content script yet.
      if (on && t.url && !RESTRICTED.test(t.url))
        await chrome.scripting
          .executeScript({ target: { tabId: t.id }, files: ["content.js"] })
          .catch(() => {})
      await notifyTab(t.id, on)
    }),
  )
}

async function pickDisplay(video?: {
  width: number
  height: number
  label: string
}): Promise<DisplayBounds | undefined> {
  try {
    const displays = await chrome.system.display.getInfo()
    if (!displays.length) return undefined
    const n = Number(/(\d+)\s*$/.exec(video?.label ?? "")?.[1] ?? 0)
    // The captured frame is the display's size in device pixels; compare
    // against a few common scale factors to find the matching display(s).
    const match = displays.filter((d) =>
      !video?.width
        ? true
        : [1, 1.25, 1.5, 2, 3].some(
            (k) => Math.abs(d.bounds.width * k - video.width) <= 4,
          ),
    )
    const pool = match.length ? match : displays
    const d = pool[(n > 0 ? n - 1 : 0) % pool.length] ?? pool[0]
    return {
      left: d.bounds.left,
      top: d.bounds.top,
      width: d.bounds.width,
      height: d.bounds.height,
    }
  } catch {
    return undefined
  }
}

async function start(
  tabId: number,
  streamId: string,
  options: RecOptions,
  mode: "tab" | "screen" = "tab",
  audio = true,
) {
  if (await getState()) throw new Error("Already recording.")
  const tab = await chrome.tabs.get(tabId)
  if (mode === "tab" && (!tab.url || RESTRICTED.test(tab.url)))
    throw new Error(
      "Chrome does not allow recording this page. Open a regular website.",
    )
  // Tabs opened before the extension was installed have no content script yet.
  if (tab.url && !RESTRICTED.test(tab.url))
    await chrome.scripting
      .executeScript({ target: { tabId }, files: ["content.js"] })
      .catch(() => {})
  await chrome.storage.local.remove("lastError")
  await setState({ tabId, startedAt: Date.now(), phase: "starting", mode })
  // Full-screen recordings run inside the "Choose the screen" window, which
  // owns the screen stream; tabs are recorded by the offscreen document.
  if (mode === "tab") {
    await ensureOffscreen()
    await toOffscreen({
      target: "offscreen",
      type: "start",
      streamId,
      options,
      mode,
      audio,
      tabId,
      title: tab.title,
      url: tab.url,
    })
  }
  if (mode === "screen") await notifyAll(true)
  else await notifyTab(tabId, true)
  await setBadge(true)
}

/** Opens the "Choose the screen you want to record" page. */
async function startScreen(tabId: number) {
  if (await getState()) throw new Error("Already recording.")
  const url = chrome.runtime.getURL(`screens.html?tab=${tabId}`)
  const win = await chrome.windows.getLastFocused().catch(() => null)
  const width = 1040
  const height = 720
  if (recorderWindow !== null)
    await chrome.windows.remove(recorderWindow).catch(() => {})
  const created = await chrome.windows.create({
    url,
    type: "popup",
    width,
    height,
    left: win?.left !== undefined && win.width ? Math.round(win.left + (win.width - width) / 2) : undefined,
    top: win?.top !== undefined && win.height ? Math.round(win.top + (win.height - height) / 2) : undefined,
    focused: true,
  })
  recorderWindow = created?.id ?? null
  await chrome.storage.session.set({ recorderWindow })
  return true
}

let recorderWindow: number | null = null
chrome.storage.session.get("recorderWindow").then((r) => {
  recorderWindow = (r.recorderWindow as number | null) ?? null
})

// Closing the recorder window mid-recording loses the screen stream.
chrome.windows.onRemoved.addListener(async (id) => {
  if (id !== recorderWindow) return
  recorderWindow = null
  await chrome.storage.session.set({ recorderWindow: null })
  const s = await getState()
  if (s?.mode === "screen" && s.phase !== "saving")
    await finish(null, "The recording window was closed, so the screen recording stopped.")
})

/** The captured frame is the display's size in device pixels. */
const fitsDisplay = (d: DisplayBounds, video?: { width: number }) =>
  !video?.width ||
  [1, 1.25, 1.5, 2, 3].some((k) => Math.abs(d.width * k - video.width) <= 4)

async function stop() {
  const s = await getState()
  if (!s) return
  await setState({ ...s, phase: "saving" })
  if (s.mode === "screen") await notifyAll(false)
  else await notifyTab(s.tabId, false)
  await toOffscreen({ target: "offscreen", type: "stop" })
}

async function finish(id: string | null, error?: string) {
  const s = await getState()
  await setState(null)
  if (s?.mode === "screen") await notifyAll(false)
  else if (s) await notifyTab(s.tabId, false)
  await closeOffscreen()
  if (s?.mode === "screen" && recorderWindow !== null) {
    const w = recorderWindow
    recorderWindow = null
    await chrome.storage.session.set({ recorderWindow: null })
    await chrome.windows.remove(w).catch(() => {})
  }
  if (error) {
    await chrome.storage.local.set({ lastError: error })
    await setBadge("err")
    return
  }
  await setBadge(false)
  if (id)
    await chrome.tabs.create({
      url: chrome.runtime.getURL(
        `editor.html?recording=${encodeURIComponent(id)}`,
      ),
    })
}

chrome.runtime.onMessage.addListener((msg: Msg, sender, sendResponse) => {
  switch (msg.type) {
    case "start":
      start(msg.tabId, msg.streamId, msg.options)
        .then(() => sendResponse({ ok: true }))
        .catch(async (e) => {
          await setState(null)
          await closeOffscreen()
          sendResponse({ ok: false, error: String(e?.message ?? e) })
        })
      return true
    case "start-screen":
      startScreen(msg.tabId)
        .then((started) => sendResponse({ ok: true, started }))
        .catch(async (e) => {
          await setState(null)
          await closeOffscreen()
          const error = String(e?.message ?? e)
          await chrome.storage.local.set({ lastError: error })
          sendResponse({ ok: false, error })
        })
      return true
    case "start-screen-picked":
      start(msg.tabId, msg.streamId, msg.options, "screen", msg.audio)
        .then(async () => {
          const rec = await getState()
          if (rec) await setState({ ...rec, display: msg.display })
          const tab = await chrome.tabs.get(msg.tabId).catch(() => null)
          sendResponse({ ok: true, title: tab?.title, url: tab?.url })
        })
        .catch(async (e) => {
          await setState(null)
          await closeOffscreen()
          sendResponse({ ok: false, error: String(e?.message ?? e) })
        })
      return true
    case "stop":
      stop().then(() => sendResponse({ ok: true }))
      return true
    case "status":
      getState().then(async (rec) =>
        sendResponse({
          rec,
          lastError: (await chrome.storage.local.get("lastError")).lastError,
        }),
      )
      return true
    case "cf-hello":
      getState().then((rec) =>
        sendResponse({
          recording:
            !!rec &&
            rec.phase !== "saving" &&
            (rec.mode === "screen" || rec.tabId === sender.tab?.id),
        }),
      )
      return true
    case "cf-events":
      getState().then(async (rec) => {
        if (!rec) return
        if (rec.mode === "screen") {
          // Map desktop coordinates onto the recorded display.
          const d = rec.display ?? (await pickDisplay(undefined))
          if (!d) return
          const events = msg.events
            .map((e) =>
              e.type === "key" || e.sx === undefined
                ? e
                : {
                    ...e,
                    x: ((e.sx ?? 0) - d.left) / d.width,
                    y: ((e.sy ?? 0) - d.top) / d.height,
                  },
            )
            .filter((e) => e.type === "key" || (e.x >= 0 && e.x <= 1 && e.y >= 0 && e.y <= 1))
          if (events.length)
            toOffscreen({
              target: "offscreen",
              type: "events",
              events,
              vw: d.width,
              vh: d.height,
            })
        } else if (rec.tabId === sender.tab?.id)
          toOffscreen({
            target: "offscreen",
            type: "events",
            events: msg.events,
            vw: msg.vw,
            vh: msg.vh,
          })
      })
      return false
    case "recording-started":
      getState().then(async (rec) => {
        if (!rec) return
        // Keep the screen chosen on our page unless Chrome's confirmation
        // dialog was used to pick a different one.
        const display =
          rec.mode !== "screen"
            ? undefined
            : rec.display && fitsDisplay(rec.display, msg.video)
              ? rec.display
              : await pickDisplay(msg.video)
        await setState({
          ...rec,
          phase: "recording",
          startedAt: msg.startedAt,
          display,
        })
      })
      return false
    case "recording-done":
      // Tell the user when no pointer data reached the recorder: auto zoom
      // and cursor follow need it.
      if (msg.events === 0)
        chrome.storage.local.set({
          lastNotice:
            "No cursor activity was captured in this recording, so auto zoom and cursor follow are unavailable. Reload the page you record (or the extension) and try again.",
        })
      else chrome.storage.local.remove("lastNotice")
      finish(msg.id)
      return false
    case "recording-error":
      finish(null, msg.message)
      return false
  }
  return false
})

// Re-arm the content script after navigations inside the recorded tab.
chrome.tabs.onUpdated.addListener(async (tabId, info) => {
  if (info.status !== "complete") return
  const s = await getState()
  if (s?.tabId === tabId && s.phase !== "saving") notifyTab(tabId, true)
})

chrome.tabs.onRemoved.addListener(async (tabId) => {
  const s = await getState()
  if (s?.tabId === tabId && s.mode !== "screen") stop()
})

chrome.commands.onCommand.addListener(async (command, tab) => {
  if (command !== "toggle-recording") return
  if (await getState()) return stop()
  if (!tab?.id) return
  try {
    const streamId = await chrome.tabCapture.getMediaStreamId({
      targetTabId: tab.id,
    })
    const { options } = await chrome.storage.local.get("options")
    await start(
      tab.id,
      streamId,
      options as RecOptions ?? { mic: false, cam: false },
    )
  } catch (e) {
    await setState(null)
    await chrome.storage.local.set({
      lastError: String((e as Error)?.message ?? e),
    })
    await setBadge("err")
  }
})

// Clean up stale state if the browser restarted mid-recording.
chrome.runtime.onStartup.addListener(async () => {
  await setState(null)
  await setBadge(false)
})
