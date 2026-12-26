import type { Project } from "../model/types"
import type { LoadedMedia } from "../media/assets"
import { buildPaths } from "../media/assets"
import { DemoScreen } from "../engine/demo"
import { videoScreen, type RenderAssets } from "../engine/types"
import { fixDuration } from "../media/videoMeta"

async function loadVideo(blob: Blob) {
  const v = document.createElement("video")
  v.muted = true
  v.playsInline = true
  v.preload = "auto"
  v.src = URL.createObjectURL(blob)
  await new Promise<void>((res, rej) => {
    v.onloadeddata = () => res()
    v.onerror = () => rej(new Error("Could not load video for export"))
  })
  await fixDuration(v)
  return v
}

export function seekVideo(v: HTMLVideoElement, t: number) {
  return new Promise<void>((resolve) => {
    const dur = Number.isFinite(v.duration) ? v.duration : t + 1
    const target = Math.max(0, Math.min(dur - 0.001, t))
    if (Math.abs(v.currentTime - target) < 1e-4 && v.readyState >= 2)
      return resolve()
    let done = false
    const finish = () => {
      if (done) return
      done = true
      v.removeEventListener("seeked", finish)
      resolve()
    }
    v.addEventListener("seeked", finish)
    v.currentTime = target
    setTimeout(finish, 3000)
  })
}

/** Independent media elements for offline rendering (the preview stays untouched). */
export async function createFrameSource(
  p: Project,
  media: LoadedMedia,
  showCamera: boolean,
) {
  const screenVid = media.screenBlob ? await loadVideo(media.screenBlob) : null
  const camVid =
    showCamera && p.camera.show && media.webcamBlob
      ? await loadVideo(media.webcamBlob)
      : null
  const screen = media.demo
    ? new DemoScreen()
    : screenVid
      ? videoScreen(screenVid, p.sources.width, p.sources.height)
      : null
  if (!screen) throw new Error("No screen source to export")
  const assets: RenderAssets = {
    screen,
    webcam: camVid,
    bgImage: media.bgImage,
    ...buildPaths(p.events, p.duration, p.style.cursor.smooth),
  }
  const camTime = (t: number) => t - p.sources.webcamOffset - p.camera.delay
  return {
    assets,
    screenVid,
    camVid,
    camTime,
    async seek(t: number) {
      await Promise.all([
        screenVid ? seekVideo(screenVid, t) : null,
        camVid ? seekVideo(camVid, camTime(t)) : null,
      ])
    },
    dispose() {
      for (const v of [screenVid, camVid]) {
        if (!v) continue
        URL.revokeObjectURL(v.src)
        v.removeAttribute("src")
        v.load()
      }
    },
  }
}
