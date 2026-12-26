import { useEffect, useState } from "react"
import type { LoadedMedia } from "./assets"
import { computePeaks, decodeAudio } from "./audio"

export const PEAKS_PER_SEC = 40

/** Combined system + mic waveform peaks across the source timeline. */
export function usePeaks(
  media: LoadedMedia,
  duration: number,
  micOffset: number,
) {
  const [peaks, setPeaks] = useState<Float32Array | null>(null)
  useEffect(() => {
    let cancelled = false
    setPeaks(null)
    if (!duration || (!media.screenBlob && !media.micBlob)) return
    ;(async () => {
      const buckets = Math.min(
        40000,
        Math.max(10, Math.ceil(duration * PEAKS_PER_SEC)),
      )
      const [sys, mic] = await Promise.all([
        media.screenBlob ? decodeAudio(media.screenBlob) : null,
        media.micBlob ? decodeAudio(media.micBlob) : null,
      ])
      if (cancelled) return
      const parts = [
        sys && computePeaks(sys, buckets, 0, duration),
        mic && computePeaks(mic, buckets, micOffset, duration),
      ].filter((x): x is Float32Array => !!x)
      if (!parts.length) return
      const out = new Float32Array(buckets)
      for (const p of parts)
        for (let i = 0; i < buckets; i++) out[i] = Math.max(out[i], p[i])
      setPeaks(out)
    })()
    return () => {
      cancelled = true
    }
  }, [media.screenBlob, media.micBlob, duration, micOffset])
  return peaks
}
