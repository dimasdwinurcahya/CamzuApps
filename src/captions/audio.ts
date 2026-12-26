import type { Project } from "../model/types"
import type { LoadedMedia } from "../media/assets"
import { decodeAudio } from "../media/audio"
import { denoisedAudio } from "../media/denoise"
import { denoiseModeOf } from "../model/types"

export const ASR_RATE = 16000

/**
 * Mono 16 kHz mix of system + microphone audio on the source timeline, which
 * is what Whisper expects. Returns null when the project has no audio.
 */
export async function speechAudio(p: Project, media: LoadedMedia): Promise<Float32Array | null> {
  const [sys, mic] = await Promise.all([
    media.screenBlob ? decodeAudio(media.screenBlob) : null,
    media.micBlob
      ? denoiseModeOf(p.audio) !== "off"
        ? denoisedAudio(media.micBlob, denoiseModeOf(p.audio) as "standard" | "ai")
        : decodeAudio(media.micBlob)
      : null,
  ])
  if (!sys && !mic) return null
  const ctx = new OfflineAudioContext(1, Math.max(1, Math.ceil(p.duration * ASR_RATE)), ASR_RATE)
  for (const [buf, offset] of [
    [sys, 0],
    [mic, p.sources.micOffset],
  ] as const) {
    if (!buf) continue
    const node = ctx.createBufferSource()
    node.buffer = buf
    node.connect(ctx.destination)
    node.start(Math.max(0, offset), Math.max(0, -offset))
  }
  const out = await ctx.startRendering()
  return out.getChannelData(0)
}

/**
 * Split audio into pieces of at most `maxLen` seconds, cutting at the quietest
 * 100 ms window near the end of each piece so words are not chopped in half.
 */
export function splitPieces(audio: Float32Array, rate = ASR_RATE, maxLen = 28, search = 4) {
  const pieces: { start: number; end: number }[] = []
  const win = Math.round(rate * 0.1)
  let start = 0
  while (start < audio.length) {
    const hardEnd = Math.min(audio.length, start + maxLen * rate)
    let end = hardEnd
    if (hardEnd < audio.length) {
      let best = Infinity
      for (let s = hardEnd - search * rate; s + win <= hardEnd; s += win) {
        if (s <= start) continue
        let e = 0
        for (let i = s; i < s + win; i++) e += audio[i] * audio[i]
        if (e < best) {
          best = e
          end = s + Math.round(win / 2)
        }
      }
    }
    pieces.push({ start, end })
    start = end
  }
  return pieces
}

/** True when a piece is effectively silent (Whisper hallucinates on silence). */
export function isSilent(audio: Float32Array, threshold = 0.012) {
  let peak = 0
  for (let i = 0; i < audio.length; i += 4) peak = Math.max(peak, Math.abs(audio[i]))
  return peak < threshold
}
