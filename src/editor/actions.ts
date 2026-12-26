import {
  createProject,
  defaultSources,
  normalizeProject,
  uid,
} from "../model/defaults"
import { useEditor } from "../model/store"
import type {
  CameraSegment,
  FxKind,
  FxSegment,
  Project,
  ZoomSegment,
} from "../model/types"
import { freeTrack, removeItems, timelineItems } from "../model/segments"
import { AUTO_ZOOM_RULES, autoZoom } from "../zoom/autoZoom"
import { DEMO_DURATION, DEMO_H, DEMO_W, demoEvents } from "../engine/demo"
import {
  getProject,
  getRecording,
  putBlob,
  putProject,
  type RecordingMeta,
} from "../storage/idb"
import {
  exportProjectFile,
  importProjectFile,
  isProjectFile,
  safeFilename,
  saveWithPicker,
} from "../storage/projectFile"
import { getMediaMeta } from "../media/videoMeta"

export const LAST_KEY = "cursorful:last-project"
export const DEMO_ID = "demo-v2"

function open(p: Project) {
  // Projects saved with older auto-zoom rules get their auto zooms rebuilt
  // (manually edited segments are kept).
  if (p.zoom.autoRules !== AUTO_ZOOM_RULES && p.zoom.autoFromClicks)
    p = withRegeneratedZooms(p)
  useEditor.getState().load(p)
  try {
    localStorage.setItem(LAST_KEY, p.id)
  } catch {
    /* storage disabled */
  }
}

export function demoProject(): Project {
  const events = demoEvents()
  const p = createProject({
    id: DEMO_ID,
    name: "Northwind walkthrough",
    duration: DEMO_DURATION,
    events,
    sources: defaultSources({
      demo: true,
      width: DEMO_W,
      height: DEMO_H,
      pageUrl: "https://app.northwind.io/overview",
    }),
  })
  p.zoom.segments = autoZoom(events, p.duration, p.zoom.depth)
  p.zoom.autoRules = AUTO_ZOOM_RULES
  p.camera.show = false
  return p
}

export async function openDemo() {
  const existing = await getProject(DEMO_ID).catch(() => undefined)
  open(existing ? normalizeProject(existing) : demoProject())
}

export function projectFromRecording(r: RecordingMeta): Project {
  const p = createProject({
    id: r.id,
    name: r.name,
    duration: r.duration,
    events: r.events,
    sources: defaultSources({
      screen: r.screenKey,
      webcam: r.webcamKey,
      mic: r.micKey,
      webcamOffset: r.webcamOffset,
      micOffset: r.micOffset,
      width: r.width,
      height: r.height,
      pageTitle: r.pageTitle,
      pageUrl: r.pageUrl,
    }),
  })
  p.zoom.segments = autoZoom(r.events, r.duration, p.zoom.depth)
  p.zoom.autoRules = AUTO_ZOOM_RULES
  p.camera.show = !!r.webcamKey
  return p
}

export async function openRecording(id: string) {
  const existing = await getProject(id)
  if (existing) return open(normalizeProject(existing))
  const r = await getRecording(id)
  if (!r) throw new Error("Recording not found in local storage.")
  const p = projectFromRecording(r)
  await putProject(p)
  open(p)
}

export async function openStoredProject(p: Project) {
  open(normalizeProject(p))
}

export async function openAnyFile(file: File) {
  if (await isProjectFile(file)) {
    const p = await importProjectFile(file)
    await putProject(p)
    return open(p)
  }
  if (
    !file.type.startsWith("video/") &&
    !/\.(mp4|webm|mov|mkv|m4v)$/i.test(file.name)
  ) {
    throw new Error(
      "Choose a video file (MP4, WebM, MOV) or a .camzu project.",
    )
  }
  const meta = await getMediaMeta(file)
  if (!meta.width || !Number.isFinite(meta.duration))
    throw new Error("This video could not be read by the browser.")
  const key = `blob-${uid()}`
  await putBlob(key, file)
  const p = createProject({
    name: file.name.replace(/\.[^.]+$/, ""),
    duration: meta.duration,
    sources: defaultSources({
      screen: key,
      width: meta.width,
      height: meta.height,
    }),
  })
  // Plain videos already contain their own cursor and window chrome.
  p.style.cursor.overlay = false
  p.crop.frame = "hidden"
  p.zoom.autoFromClicks = false
  await putProject(p)
  open(p)
}

export async function saveProjectAs(p: Project) {
  const blob = await exportProjectFile(p)
  return saveWithPicker(
    blob,
    `${safeFilename(p.name)}.camzu`,
    "Camzu project",
    ".camzu",
  )
}

// ---- Timeline editing --------------------------------------------------

const edit = (fn: (p: Project) => Project) => useEditor.getState().edit(fn)

export function addSegmentAt(t: number, preferTrack?: number) {
  const p = useEditor.getState().project
  if (!p) return
  const len = Math.min(2.5, p.duration)
  const start = Math.max(0, Math.min(t, p.duration - len))
  const end = start + len
  const track = freeTrack(p, start, end, preferTrack)
  const seg: ZoomSegment = {
    id: uid(),
    start,
    end,
    depth: p.zoom.depth,
    target: "auto",
    track,
  }
  edit((q) => ({
    ...q,
    zoom: {
      ...q.zoom,
      tracks: Math.max(q.zoom.tracks, track + 1),
      segments: [...q.zoom.segments, seg],
    },
  }))
  useEditor.getState().select([seg.id])
}

const FX_DEFAULTS: { [K in FxKind]: Omit<Extract<FxSegment, { kind: K }>, "id" | "start" | "end" | "track"> } = {
  crop: { kind: "crop", inset: { top: 0.1, right: 0.1, bottom: 0.1, left: 0.1 } },
  speed: { kind: "speed", rate: 2 },
  audio: { kind: "audio", volume: 0 },
  text: { kind: "text", text: "Your text", x: 0.5, y: 0.14, size: 0.06, color: "#ffffff", background: true },
  blur: { kind: "blur", rect: { x: 0.3, y: 0.3, w: 0.4, h: 0.3 }, amount: 1 },
}

/** Add an effect segment (crop, speed, audio, text, blur) at the playhead. */
export function addFxAt(kind: FxKind, t: number) {
  const p = useEditor.getState().project
  if (!p) return
  const len = Math.min(3, p.duration)
  const start = Math.max(0, Math.min(t, p.duration - len))
  const end = start + len
  const track = freeTrack(p, start, end)
  const seg = { ...FX_DEFAULTS[kind], id: uid(), start, end, track } as FxSegment
  edit((q) => ({
    ...q,
    zoom: { ...q.zoom, tracks: Math.max(q.zoom.tracks, track + 1) },
    segments: [...q.segments, seg],
  }))
  const st = useEditor.getState()
  st.select([seg.id])
  st.setPanel("segment")
}

/** Add a camera segment (overrides the global camera settings for a range). */
export function addCameraSegmentAt(t: number) {
  const p = useEditor.getState().project
  if (!p) return
  const len = Math.min(5, p.duration)
  const start = Math.max(0, Math.min(t, p.duration - len))
  const end = start + len
  const track = freeTrack(p, start, end)
  const seg: CameraSegment = { id: uid(), start, end, overrides: {}, track }
  edit((q) => ({
    ...q,
    zoom: { ...q.zoom, tracks: Math.max(q.zoom.tracks, track + 1) },
    camera: { ...q.camera, segments: [...q.camera.segments, seg] },
  }))
  const st = useEditor.getState()
  st.select([seg.id])
  st.setPanel("camera")
  return seg.id
}

export function splitAt(t: number) {
  const { project: p, selected } = useEditor.getState()
  if (!p) return
  const candidates = timelineItems(p).filter(
    (s) => t > s.start + 0.15 && t < s.end - 0.15,
  )
  const target =
    candidates.find((s) => selected.includes(s.id)) ?? candidates[0]
  if (!target) return
  const id = uid()
  edit((q) => {
    const cut = <T extends { id: string; start: number; end: number }>(
      list: T[],
      extra: Partial<T> = {},
    ) =>
      list.flatMap((s) =>
        s.id === target.id
          ? [
              { ...s, end: t, ...extra },
              { ...s, id, start: t, ...extra },
            ]
          : [s],
      )
    if (target.kind === "zoom")
      return {
        ...q,
        zoom: {
          ...q.zoom,
          segments: cut(q.zoom.segments, { auto: false } as Partial<ZoomSegment>),
        },
      }
    if (target.kind === "camera")
      return { ...q, camera: { ...q.camera, segments: cut(q.camera.segments) } }
    return { ...q, segments: cut(q.segments) }
  })
  useEditor.getState().select([id])
}

export function deleteSelected() {
  const { selected } = useEditor.getState()
  if (!selected.length) return
  edit((q) => removeItems(q, selected))
  useEditor.getState().select([])
}

export function regenerateAutoZooms() {
  edit(withRegeneratedZooms)
}

function withRegeneratedZooms(q: Project): Project {
  {
    const manual = q.zoom.segments.filter((s) => !s.auto)
    const autoIds = new Set(q.zoom.segments.filter((s) => s.auto).map((s) => s.id))
    const occupied = timelineItems(q).filter((i) => !autoIds.has(i.id))
    const generated = autoZoom(q.events, q.duration, q.zoom.depth).map((s) => {
      // Drop generated segments onto the first track that has room.
      for (let tr = 0; tr < 8; tr++) {
        if (
          !occupied.some(
            (m) => m.track === tr && m.start < s.end && m.end > s.start,
          )
        )
          return { ...s, track: tr }
      }
      return s
    })
    const tracks = Math.max(q.zoom.tracks, ...generated.map((s) => s.track + 1))
    return {
      ...q,
      zoom: {
        ...q.zoom,
        tracks,
        segments: [...manual, ...generated],
        autoRules: AUTO_ZOOM_RULES,
      },
    }
  }
}

export function addCutAt(t: number) {
  const p = useEditor.getState().project
  if (!p) return
  const len = Math.min(1, p.duration / 10)
  const start = Math.max(0, Math.min(t, p.duration - len))
  const cut = { id: uid(), start, end: start + len }
  edit((q) => ({ ...q, cuts: [...q.cuts, cut] }))
  useEditor.getState().select([cut.id])
}

export function addTrack() {
  edit((q) => ({
    ...q,
    zoom: { ...q.zoom, tracks: Math.min(8, q.zoom.tracks + 1) },
  }))
}
