import { GRADIENTS, WALLPAPERS } from "../model/defaults"
import type { StyleSettings } from "../model/types"

const wallpaperCache = new Map<string, HTMLCanvasElement | OffscreenCanvas>()

function makeCanvas(w: number, h: number) {
  if (typeof OffscreenCanvas !== "undefined") return new OffscreenCanvas(w, h)
  const c = document.createElement("canvas")
  c.width = w
  c.height = h
  return c
}

export function gradientCss(i: number) {
  const [a, b, deg] = GRADIENTS[i % GRADIENTS.length]
  return `linear-gradient(${deg}deg, ${a}, ${b})`
}

export function wallpaperCss(i: number) {
  const w = WALLPAPERS[i % WALLPAPERS.length]
  const blobs = w.blobs
    .map(
      ([x, y, r, c]) =>
        `radial-gradient(circle at ${x * 100}% ${y * 100}%, ${c} 0%, transparent ${r * 100}%)`,
    )
    .join(",")
  return `${blobs}, ${w.base}`
}

function drawWallpaper(i: number, w: number, h: number) {
  const key = `${i}:${w}x${h}`
  const hit = wallpaperCache.get(key)
  if (hit) return hit
  const c = makeCanvas(w, h)
  const ctx = c.getContext("2d") as CanvasRenderingContext2D
  const wp = WALLPAPERS[i % WALLPAPERS.length]
  ctx.fillStyle = wp.base
  ctx.fillRect(0, 0, w, h)
  const m = Math.max(w, h)
  for (const [x, y, r, color] of wp.blobs) {
    const g = ctx.createRadialGradient(x * w, y * h, 0, x * w, y * h, r * m)
    g.addColorStop(0, color)
    g.addColorStop(1, color + "00")
    ctx.fillStyle = g
    ctx.fillRect(0, 0, w, h)
  }
  if (wallpaperCache.size > 24) wallpaperCache.clear()
  wallpaperCache.set(key, c)
  return c
}

export function drawBackground(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  bg: StyleSettings["background"],
  customImage?: CanvasImageSource & { width: number; height: number } | null,
) {
  switch (bg.type) {
    case "hidden":
      ctx.fillStyle = "#000"
      ctx.fillRect(0, 0, W, H)
      return
    case "color":
      ctx.fillStyle = bg.color
      ctx.fillRect(0, 0, W, H)
      return
    case "gradient": {
      const [a, b, deg] = GRADIENTS[bg.gradient % GRADIENTS.length]
      // CSS angle semantics: 0deg = to top, 90deg = to right.
      const rad = ((deg - 90) * Math.PI) / 180
      const len = Math.abs(W * Math.cos(rad)) + Math.abs(H * Math.sin(rad))
      const cx = W / 2
      const cy = H / 2
      const dx = (Math.cos(rad) * len) / 2
      const dy = (Math.sin(rad) * len) / 2
      const g = ctx.createLinearGradient(cx - dx, cy - dy, cx + dx, cy + dy)
      g.addColorStop(0, a)
      g.addColorStop(1, b)
      ctx.fillStyle = g
      ctx.fillRect(0, 0, W, H)
      return
    }
    case "image": {
      if (bg.customImage && customImage) {
        const s = Math.max(W / customImage.width, H / customImage.height)
        const w = customImage.width * s
        const h = customImage.height * s
        ctx.drawImage(customImage, (W - w) / 2, (H - h) / 2, w, h)
        return
      }
      // Render wallpapers at a capped size; they're soft so upscaling is invisible.
      const scale = Math.min(1, 640 / Math.max(W, H))
      const w = Math.max(16, Math.round(W * scale))
      const h = Math.max(16, Math.round(H * scale))
      ctx.drawImage(
        drawWallpaper(bg.image, w, h) as CanvasImageSource,
        0,
        0,
        W,
        H,
      )
      return
    }
  }
}
