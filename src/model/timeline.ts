import type { Project } from "./types"
import { gainAt, rateAt } from "./segments"

/** [sourceStart, sourceEnd, rate?, gain?] — rate 1 / gain 1 when omitted. */
export type Piece = [number, number, number?, number?]

/** Source-time ranges that survive trimming and cuts, in order. */
export function keptRanges(
  p: Pick<Project, "trim" | "cuts" | "duration">,
): [number, number][] {
  const start = Math.max(0, p.trim.start)
  const end = Math.min(p.duration, p.trim.end)
  const cuts = [...p.cuts].sort((a, b) => a.start - b.start)
  const out: [number, number][] = []
  let cur = start
  for (const c of cuts) {
    if (c.end <= cur || c.start >= end) continue
    if (c.start > cur) out.push([cur, Math.min(c.start, end)])
    cur = Math.max(cur, c.end)
  }
  if (cur < end) out.push([cur, end])
  return out.filter(([a, b]) => b - a > 1e-3)
}

type TimeProject = Pick<Project, "trim" | "cuts" | "duration"> &
  Partial<Pick<Project, "segments">>

/**
 * Kept ranges split at speed/audio segment edges, each with its playback
 * rate and volume. This is the output timeline.
 */
export function timePieces(p: TimeProject): Piece[] {
  const segs = (p.segments ?? []).filter((s) => s.kind === "speed" || s.kind === "audio")
  const q = { segments: segs }
  const out: Piece[] = []
  for (const [a, b] of keptRanges(p)) {
    const cuts = [a, b]
    for (const s of segs) for (const e of [s.start, s.end]) if (e > a && e < b) cuts.push(e)
    cuts.sort((x, y) => x - y)
    for (let i = 0; i < cuts.length - 1; i++) {
      const [x, y] = [cuts[i], cuts[i + 1]]
      if (y - x < 1e-4) continue
      const mid = (x + y) / 2
      out.push([x, y, Math.max(0.1, rateAt(q, mid)), gainAt(q, mid)])
    }
  }
  return out
}

const pieceLen = ([a, b, r = 1]: Piece) => (b - a) / r

export function outputDuration(p: TimeProject) {
  return timePieces(p).reduce((s, x) => s + pieceLen(x), 0)
}

/** Map output time -> source time. */
export function outputToSource(ranges: Piece[], t: number) {
  let acc = 0
  for (const x of ranges) {
    const len = pieceLen(x)
    if (t < acc + len) return x[0] + (t - acc) * (x[2] ?? 1)
    acc += len
  }
  return ranges.length ? ranges[ranges.length - 1][1] : 0
}

/** Map source time -> output time, or null if it falls in a removed region. */
export function sourceToOutput(
  ranges: Piece[],
  t: number,
): number | null {
  let acc = 0
  for (const x of ranges) {
    const [a, b, r = 1] = x
    if (t >= a && t <= b) return acc + (t - a) / r
    acc += pieceLen(x)
  }
  return null
}

export function formatTime(t: number, withMs = true) {
  const s = Math.max(0, t)
  const m = Math.floor(s / 60)
  const sec = Math.floor(s % 60)
  const cs = Math.floor((s % 1) * 100)
  const base = `${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`
  return withMs ? `${base}.${String(cs).padStart(2, "0")}` : base
}
