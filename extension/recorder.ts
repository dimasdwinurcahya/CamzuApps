import type { OffscreenMsg, RawEvent, RecOptions } from "./messages"
import type { CursorEvent } from "../src/model/types"
import { putBlob, putRecording } from "../src/storage/idb"

/**
 * Recorder shared by the offscreen document (tab recordings) and the
 * "Choose the screen" window (full-screen recordings — Chrome only lets the
 * page that received the screen permission open that stream). Owns the
 * MediaStreams and MediaRecorders, collects pointer events, and writes the
 * finished recording to IndexedDB for the bundled editor.
 */

interface Track {
  recorder: MediaRecorder
  chunks: Blob[]
  startedAt: number
  stopped: Promise<void>
  stream: MediaStream
}

interface Session {
  screen: Track
  cam: Track | null
  mic: Track | null
  audioCtx: AudioContext
  events: CursorEvent[]
  pending: RawEvent[]
  vw: number
  vh: number
  title?: string
  url?: string
  width: number
  height: number
}

let session: Session | null = null
/** Events that arrive while the recorders are still starting up. */
let early: { events: RawEvent[]; vw: number; vh: number }[] = []

const now = () => performance.timeOrigin + performance.now()
const pick = (types: string[]) =>
  types.find((t) => MediaRecorder.isTypeSupported(t)) ?? ""

function record(
  stream: MediaStream,
  mimeType: string,
  bitrate: { video?: number; audio?: number },
): Promise<Track> {
  return new Promise((resolve, reject) => {
    const recorder = new MediaRecorder(stream, {
      mimeType,
      videoBitsPerSecond: bitrate.video,
      audioBitsPerSecond: bitrate.audio,
      // Frequent keyframes make per-frame seeking during export much faster.
      videoKeyFrameIntervalDuration: 1000,
    } as MediaRecorderOptions)
    const chunks: Blob[] = []
    recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data)
    const stopped = new Promise<void>((r) =>
      recorder.addEventListener("stop", () => r()),
    )
    recorder.onstart = () =>
      resolve({ recorder, chunks, startedAt: now(), stopped, stream })
    recorder.onerror = (e) =>
      reject(
        (e as unknown as { error: Error }).error ?? new Error("Recorder error"),
      )
    recorder.start(1000)
  })
}

export async function startRecording(msg: {
  mode: "tab" | "screen"
  audio: boolean
  streamId: string
  options: RecOptions
  title?: string
  url?: string
  /** Already-open capture stream (full-screen mode). */
  stream?: MediaStream
}) {
  if (session) throw new Error("Already recording.")
  const warnings: string[] = []
  const source = msg.mode === "screen" ? "desktop" : "tab"
  const withAudio = msg.mode === "screen" ? msg.audio : true
  const tabStream = msg.stream ?? await navigator.mediaDevices.getUserMedia({
    audio: withAudio
      ? {
          mandatory: {
            chromeMediaSource: source,
            chromeMediaSourceId: msg.streamId,
          },
        }
      : false,
    video: {
      // Tab recordings: don't burn the system pointer in; the editor draws
      // its own animated cursor. Full-screen recordings keep the real pointer
      // because Chrome only reports it while it is over a web page.
      ...(msg.mode === "tab" ? { cursor: "never" } : {}),
      mandatory: {
        chromeMediaSource: source,
        chromeMediaSourceId: msg.streamId,
        minWidth: 16,
        minHeight: 16,
        maxWidth: 3840,
        maxHeight: 2160,
        maxFrameRate: 30,
      },
    },
  } as unknown as MediaStreamConstraints)

  if (msg.mode === "tab")
    await tabStream
      .getVideoTracks()[0]
      ?.applyConstraints({ cursor: "never" } as MediaTrackConstraints)
      .catch(() => {})

  // Capturing a tab mutes it for the user; route the audio back to the speakers.
  // (Screen capture does not mute anything, so routing it would echo.)
  const audioCtx = new AudioContext()
  if (msg.mode === "tab" && tabStream.getAudioTracks().length)
    audioCtx.createMediaStreamSource(tabStream).connect(audioCtx.destination)

  let micStream: MediaStream | null = null
  let camStream: MediaStream | null = null
  if (msg.options.mic) {
    try {
      micStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      })
    } catch {
      warnings.push("Microphone permission missing — recording without mic.")
    }
  }
  if (msg.options.cam) {
    try {
      camStream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 1280 },
          height: { ideal: 720 },
          frameRate: { ideal: 30 },
        },
      })
    } catch {
      warnings.push("Camera permission missing — recording without camera.")
    }
  }

  const videoMime = pick([
    "video/webm;codecs=vp9,opus",
    "video/webm;codecs=vp8,opus",
    "video/webm",
  ])
  const camMime = pick([
    "video/webm;codecs=vp9",
    "video/webm;codecs=vp8",
    "video/webm",
  ])
  const micMime = pick(["audio/webm;codecs=opus", "audio/webm"])
  const settings = tabStream.getVideoTracks()[0]?.getSettings() ?? {}

  const [screen, cam, mic] = await Promise.all([
    record(tabStream, videoMime, { video: 12_000_000, audio: 160_000 }),
    camStream ? record(camStream, camMime, { video: 3_000_000 }) : null,
    micStream ? record(micStream, micMime, { audio: 128_000 }) : null,
  ])

  session = {
    screen,
    cam,
    mic,
    audioCtx,
    events: [],
    pending: [],
    vw: 0,
    vh: 0,
    title: msg.title,
    url: msg.url,
    width: settings.width ?? 1920,
    height: settings.height ?? 1080,
  }
  // Replay pointer activity buffered during start-up (t < 0 is dropped).
  for (const b of early) addEvents(b.events, b.vw, b.vh)
  early = []
  chrome.runtime.sendMessage({
    type: "recording-started",
    startedAt: Date.now(),
    warnings,
    video: {
      width: settings.width ?? 0,
      height: settings.height ?? 0,
      label: tabStream.getVideoTracks()[0]?.label ?? "",
    },
  })
}

function addEvents(events: RawEvent[], vw: number, vh: number) {
  const s = session
  if (!s) {
    early.push({ events, vw, vh })
    if (early.length > 400) early.shift()
    return
  }
  for (const ev of events) {
    const t = (ev.e - s.screen.startedAt) / 1000
    if (t < 0) continue
    s.events.push({
      t: Math.round(t * 1000) / 1000,
      x: ev.x,
      y: ev.y,
      type: ev.type,
      key: ev.key,
      vw,
      vh,
    })
  }
}

async function stop() {
  const s = session
  if (!s) return
  session = null
  const tracks = [s.screen, s.cam, s.mic].filter((t): t is Track => !!t)
  const stopAt = now()
  tracks.forEach((t) => t.recorder.state !== "inactive" && t.recorder.stop())
  await Promise.all(tracks.map((t) => t.stopped))
  tracks.forEach((t) => t.stream.getTracks().forEach((tr) => tr.stop()))
  s.audioCtx.close()

  const id = `rec-${Date.now().toString(36)}`
  const blob = (t: Track) =>
    new Blob(t.chunks, { type: t.recorder.mimeType.split(";")[0] })
  await putBlob(`${id}-screen`, blob(s.screen))
  if (s.cam) await putBlob(`${id}-webcam`, blob(s.cam))
  if (s.mic) await putBlob(`${id}-mic`, blob(s.mic))

  let host = ""
  try {
    host = s.url ? new URL(s.url).host : ""
  } catch {
    /* ignore */
  }
  const when = new Date().toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })
  await putRecording({
    id,
    name: `${host || s.title || "Recording"} · ${when}`,
    createdAt: Date.now(),
    duration: (stopAt - s.screen.startedAt) / 1000,
    screenKey: `${id}-screen`,
    webcamKey: s.cam ? `${id}-webcam` : undefined,
    micKey: s.mic ? `${id}-mic` : undefined,
    webcamOffset: s.cam ? (s.cam.startedAt - s.screen.startedAt) / 1000 : 0,
    micOffset: s.mic ? (s.mic.startedAt - s.screen.startedAt) / 1000 : 0,
    width: s.width,
    height: s.height,
    events: s.events.sort((a, b) => a.t - b.t),
    pageTitle: s.title,
    pageUrl: s.url,
  })
  const clicks = s.events.filter((e) => e.type === "down").length
  chrome.runtime.sendMessage({
    type: "recording-done",
    id,
    events: s.events.length,
    clicks,
  })
}

export const isRecording = () => !!session

/** Listen for start/stop/events from the service worker. */
export function installRecorder(opts: { onSaved?: () => void } = {}) {
chrome.runtime.onMessage.addListener((msg: OffscreenMsg) => {
  if (msg?.target !== "offscreen") return
  if (msg.type === "start") {
    startRecording(msg).catch((e) =>
      chrome.runtime.sendMessage({
        type: "recording-error",
        message: `Could not start recording: ${e?.message ?? e}`,
      }),
    )
  } else if (msg.type === "stop") {
    stop().then(() => opts.onSaved?.()).catch((e) =>
      chrome.runtime.sendMessage({
        type: "recording-error",
        message: `Could not save recording: ${e?.message ?? e}`,
      }),
    )
  } else if (msg.type === "events") {
    addEvents(msg.events, msg.vw, msg.vh)
  }
})
}
