import type { CursorPath } from "../zoom/cursorPath"

export interface ScreenSource {
  width: number
  height: number
  /** Called with the source time before a frame is drawn (synthetic sources render here). */
  prepare?: (t: number) => void
  image: () => CanvasImageSource | null
}

export interface RenderAssets {
  screen: ScreenSource
  webcam?: HTMLVideoElement | null
  bgImage?: HTMLImageElement | ImageBitmap | null
  cursorPath: CursorPath
  cameraPath: CursorPath
}

export interface RenderOptions {
  showCamera: boolean
  showCaptions: boolean
}

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

export function videoScreen(
  video: HTMLVideoElement,
  width: number,
  height: number,
): ScreenSource {
  return {
    get width() {
      return video.videoWidth || width
    },
    get height() {
      return video.videoHeight || height
    },
    image: () => (video.readyState >= 2 ? video : null),
  }
}
