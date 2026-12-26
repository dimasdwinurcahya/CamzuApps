import { useEffect, useMemo, useState } from "react"
import type { Project } from "../model/types"
import { getBlob } from "../storage/idb"
import { DemoScreen } from "../engine/demo"
import { videoScreen, type ScreenSource } from "../engine/types"
import {
  buildCursorPath,
  buildCameraPath,
  CURSOR_SPRING,
  type CursorPath,
} from "../zoom/cursorPath"

export interface LoadedMedia {
  screenBlob: Blob | null
  webcamBlob: Blob | null
  micBlob: Blob | null
  screenUrl: string | null
  webcamUrl: string | null
  micUrl: string | null
  bgImage: HTMLImageElement | null
  demo: DemoScreen | null
}

const EMPTY: LoadedMedia = {
  screenBlob: null,
  webcamBlob: null,
  micBlob: null,
  screenUrl: null,
  webcamUrl: null,
  micUrl: null,
  bgImage: null,
  demo: null,
}

/** Load media blobs for a project from IndexedDB and expose object URLs. */
export function useProjectMedia(project: Project | null) {
  const [media, setMedia] = useState<LoadedMedia>(EMPTY)
  const [error, setError] = useState<string | null>(null)
  const s = project?.sources
  const key = project
    ? `${project.id}|${s?.screen}|${s?.webcam}|${s?.mic}|${s?.demo}`
    : ""

  useEffect(() => {
    if (!project) {
      setMedia(EMPTY)
      return
    }
    let cancelled = false
    const urls: string[] = []
    const mk = (b: Blob | null | undefined) => {
      if (!b) return null
      const u = URL.createObjectURL(b)
      urls.push(u)
      return u
    }
    ;(async () => {
      try {
        const [screenBlob, webcamBlob, micBlob] = await Promise.all([
          s?.screen ? getBlob(s.screen) : undefined,
          s?.webcam ? getBlob(s.webcam) : undefined,
          s?.mic ? getBlob(s.mic) : undefined,
        ])
        if (cancelled) return
        if (s?.screen && !screenBlob)
          setError(
            "The screen recording for this project is missing from local storage.",
          )
        else setError(null)
        setMedia((m) => ({
          ...m,
          screenBlob: screenBlob ?? null,
          webcamBlob: webcamBlob ?? null,
          micBlob: micBlob ?? null,
          screenUrl: mk(screenBlob),
          webcamUrl: mk(webcamBlob),
          micUrl: mk(micBlob),
          demo: s?.demo ? new DemoScreen() : null,
        }))
      } catch (e) {
        if (!cancelled) setError(String((e as Error).message ?? e))
      }
    })()
    return () => {
      cancelled = true
      urls.forEach((u) => URL.revokeObjectURL(u))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  const bgKey = project?.style.background.customImage
  useEffect(() => {
    if (!bgKey) {
      setMedia((m) => ({ ...m, bgImage: null }))
      return
    }
    let url: string | null = null
    let cancelled = false
    getBlob(bgKey).then((b) => {
      if (!b || cancelled) return
      url = URL.createObjectURL(b)
      const img = new Image()
      img.onload = () => !cancelled && setMedia((m) => ({ ...m, bgImage: img }))
      img.src = url
    })
    return () => {
      cancelled = true
      if (url) URL.revokeObjectURL(url)
    }
  }, [bgKey])

  return { media, error }
}

/** Cursor trajectories are expensive to build; memoize by events + settings. */
export function useCursorPaths(project: Project | null) {
  const events = project?.events
  const duration = project?.duration ?? 0
  const smooth = project?.style.cursor.smooth ?? true
  return useMemo(
    () => buildPaths(events ?? [], duration, smooth),
    [events, duration, smooth],
  )
}

export function buildPaths(
  events: Project["events"],
  duration: number,
  smooth: boolean,
) {
  return {
    cursorPath: buildCursorPath(
      events,
      duration,
      smooth ? CURSOR_SPRING : null,
    ),
    cameraPath: buildCameraPath(events, duration),
  } satisfies { cursorPath: CursorPath; cameraPath: CursorPath }
}

export function screenSourceFor(
  media: LoadedMedia,
  video: HTMLVideoElement | null,
  project: Project,
): ScreenSource | null {
  if (media.demo) return media.demo
  if (video)
    return videoScreen(video, project.sources.width, project.sources.height)
  return null
}
