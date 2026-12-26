import type { Caption, CaptionWord } from "../model/types"
import { uid } from "../model/defaults"

export interface GroupOptions {
  maxChars: number
  maxWords: number
  /** Silence (s) that forces a new caption. */
  maxGap: number
  maxDuration: number
}

const DEFAULTS: GroupOptions = { maxChars: 42, maxWords: 8, maxGap: 0.8, maxDuration: 5 }

const round = (n: number) => Math.round(n * 1000) / 1000

/**
 * Turn word timings into readable caption lines: break on pauses, sentence
 * ends, and length limits so each caption fits on one or two lines.
 */
export function groupWords(input: CaptionWord[], opts: Partial<GroupOptions> = {}): Caption[] {
  const o = { ...DEFAULTS, ...opts }
  const words = input
    .map((w) => ({ ...w, text: w.text.trim() }))
    .filter((w) => w.text.length > 0 && Number.isFinite(w.start))
    .sort((a, b) => a.start - b.start)
  const out: Caption[] = []
  let cur: CaptionWord[] = []
  const flush = () => {
    if (!cur.length) return
    out.push({
      id: uid(),
      start: round(cur[0].start),
      end: round(Math.max(cur[cur.length - 1].end, cur[0].start + 0.3)),
      text: cur.map((w) => w.text).join(" "),
      words: cur.map((w) => ({ text: w.text, start: round(w.start), end: round(w.end) })),
    })
    cur = []
  }
  for (const w of words) {
    if (cur.length) {
      const last = cur[cur.length - 1]
      const chars = cur.reduce((s, x) => s + x.text.length + 1, 0) + w.text.length
      if (
        w.start - last.end > o.maxGap ||
        /[.?!…]$/.test(last.text) ||
        chars > o.maxChars ||
        cur.length >= o.maxWords ||
        w.end - cur[0].start > o.maxDuration
      ) {
        flush()
      }
    }
    cur.push(w)
  }
  flush()
  return out
}

/**
 * Fallback when only segment timings are available: split long segments into
 * shorter captions, distributing time proportionally to text length.
 */
export function groupSegments(segments: { text: string; start: number; end: number }[], maxChars = 42): Caption[] {
  const out: Caption[] = []
  for (const s of segments) {
    const words = s.text.trim().split(/\s+/).filter(Boolean)
    if (!words.length || !(s.end > s.start)) continue
    const lines: string[][] = [[]]
    for (const w of words) {
      const line = lines[lines.length - 1]
      if (line.length && line.join(" ").length + w.length + 1 > maxChars) lines.push([w])
      else line.push(w)
    }
    const total = lines.reduce((n, l) => n + l.join(" ").length, 0)
    let t = s.start
    for (const line of lines) {
      const text = line.join(" ")
      const dur = ((s.end - s.start) * text.length) / total
      out.push({ id: uid(), start: round(t), end: round(t + dur), text })
      t += dur
    }
  }
  return out
}

export function captionAt(items: Caption[], t: number): Caption | undefined {
  return items.find((c) => t >= c.start && t < c.end)
}

export function sortCaptions(items: Caption[]) {
  return [...items].sort((a, b) => a.start - b.start)
}
