import type { FxKind, FxSegment, Project } from "./types"

/** Everything that occupies a timeline row. */
export type ItemKind = "zoom" | "camera" | FxKind

export interface TimelineItem {
  id: string
  kind: ItemKind
  start: number
  end: number
  track: number
}

export function timelineItems(p: Project): TimelineItem[] {
  return [
    ...p.zoom.segments.map((s) => ({ id: s.id, kind: "zoom" as const, start: s.start, end: s.end, track: s.track })),
    ...p.camera.segments.map((s) => ({ id: s.id, kind: "camera" as const, start: s.start, end: s.end, track: s.track ?? 0 })),
    ...p.segments.map((s) => ({ id: s.id, kind: s.kind, start: s.start, end: s.end, track: s.track })),
  ]
}

export function findItem(p: Project, id: string) {
  return timelineItems(p).find((i) => i.id === id)
}

export function trackIsFree(p: Project, track: number, start: number, end: number, ignore?: string) {
  return !timelineItems(p).some(
    (s) => s.track === track && s.id !== ignore && s.start < end && s.end > start,
  )
}

/** First row (existing or new) where [start, end) fits. */
export function freeTrack(p: Project, start: number, end: number, prefer?: number) {
  if (prefer !== undefined && prefer >= 0 && trackIsFree(p, prefer, start, end)) return prefer
  for (let i = 0; i < p.zoom.tracks; i++) if (trackIsFree(p, i, start, end)) return i
  return p.zoom.tracks
}

type Patch = Partial<{ start: number; end: number; track: number }>

export function updateItem(p: Project, id: string, patch: Patch): Project {
  if (p.zoom.segments.some((s) => s.id === id))
    return {
      ...p,
      zoom: {
        ...p.zoom,
        segments: p.zoom.segments.map((s) => (s.id === id ? { ...s, ...patch, auto: false } : s)),
      },
    }
  if (p.camera.segments.some((s) => s.id === id))
    return {
      ...p,
      camera: {
        ...p.camera,
        segments: p.camera.segments.map((s) => (s.id === id ? { ...s, ...patch } : s)),
      },
    }
  return { ...p, segments: p.segments.map((s) => (s.id === id ? { ...s, ...patch } : s)) }
}

export function removeItems(p: Project, ids: string[]): Project {
  return {
    ...p,
    zoom: { ...p.zoom, segments: p.zoom.segments.filter((s) => !ids.includes(s.id)) },
    camera: { ...p.camera, segments: p.camera.segments.filter((s) => !ids.includes(s.id)) },
    segments: p.segments.filter((s) => !ids.includes(s.id)),
    cuts: p.cuts.filter((c) => !ids.includes(c.id)),
  }
}

/** Active effect of `kind` at source time t (last added wins). */
export function fxAt<K extends FxKind>(
  segs: FxSegment[],
  kind: K,
  t: number,
): Extract<FxSegment, { kind: K }> | undefined {
  let hit: FxSegment | undefined
  for (const s of segs) if (s.kind === kind && t >= s.start && t < s.end) hit = s
  return hit as Extract<FxSegment, { kind: K }> | undefined
}

export function allFxAt<K extends FxKind>(segs: FxSegment[], kind: K, t: number) {
  return segs.filter((s) => s.kind === kind && t >= s.start && t < s.end) as Extract<FxSegment, { kind: K }>[]
}

export const rateAt = (p: Pick<Project, "segments">, t: number) =>
  fxAt(p.segments ?? [], "speed", t)?.rate ?? 1
export const gainAt = (p: Pick<Project, "segments">, t: number) =>
  fxAt(p.segments ?? [], "audio", t)?.volume ?? 1
