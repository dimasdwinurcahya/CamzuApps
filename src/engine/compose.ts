import type { Project, Resolution } from "../model/types"
import { clamp, zoomAt } from "../zoom/autoZoom"
import { sampleCursor, type CursorPath } from "../zoom/cursorPath"
import { drawBackground } from "./backgrounds"
import { drawCaptions } from "./captions"
import { cameraAt } from "../model/camera"
import { allFxAt, fxAt } from "../model/segments"
import type { TextFx } from "../model/types"
import { maskAt } from "./camMask"
import type { Rect, RenderAssets, RenderOptions } from "./types"

const ASPECTS: Record<string, number> = {
  "16:9": 16 / 9,
  "9:16": 9 / 16,
  "4:3": 4 / 3,
  "1:1": 1,
  "4:5": 4 / 5,
}
const RES_SHORT: Record<Resolution, number> = {
  "720p": 720,
  "1080p": 1080,
  "1440p": 1440,
  "4k": 2160,
}
const BAR_RATIO = { default: 0.034, minimal: 0.02, hidden: 0 }
const CURSOR_SIZE = { small: 0.016, medium: 0.022, large: 0.03, xl: 0.04 }
const CLICK_RADIUS = { subtle: 0.018, moderate: 0.03, strong: 0.046 }
const CAM_SIZE = { small: 0.2, medium: 0.28, large: 0.38 }
/** How much smaller the facecam bubble gets at full zoom. */
const ZOOM_SHRINK = 0.3

function croppedSize(p: Project, srcW: number, srcH: number) {
  const { top, right, bottom, left } = p.crop.inset
  return {
    w: srcW * Math.max(0.05, 1 - left - right),
    h: srcH * Math.max(0.05, 1 - top - bottom),
  }
}

export function canvasAspect(p: Project, srcW: number, srcH: number) {
  if (p.style.aspect !== "auto") return ASPECTS[p.style.aspect]
  const c = croppedSize(p, srcW, srcH)
  const bar = p.style.background.type === "hidden" ? 0 : BAR_RATIO[p.crop.frame]
  return c.w / (c.h + c.w * bar)
}

const even = (n: number) => Math.max(2, Math.round(n / 2) * 2)

/** Output pixel size for a resolution label; the label is the short side. */
export function outputSize(
  p: Project,
  srcW: number,
  srcH: number,
  res: Resolution,
) {
  const a = canvasAspect(p, srcW, srcH)
  const short = RES_SHORT[res]
  return a >= 1
    ? { w: even(short * a), h: even(short) }
    : { w: even(short), h: even(short / a) }
}

export interface Layout {
  /** Outer window rect (frame bar + video). */
  window: Rect
  /** Where the cropped video is drawn. */
  video: Rect
  bar: number
  radius: number
  hidden: boolean
}

export function computeLayout(
  p: Project,
  W: number,
  H: number,
  srcW: number,
  srcH: number,
): Layout {
  const hidden = p.style.background.type === "hidden"
  const pad = hidden ? 0 : p.style.background.padding * Math.min(W, H)
  const c = croppedSize(p, srcW, srcH)
  if (hidden) {
    // No background: the screen covers the whole frame (centre-cropped to
    // the aspect ratio), with no padding, frame bar or rounded corners.
    const vw = Math.max(W, (H * c.w) / c.h)
    const vh = (vw * c.h) / c.w
    return {
      window: { x: 0, y: 0, w: W, h: H },
      video: { x: (W - vw) / 2, y: (H - vh) / 2, w: vw, h: vh },
      bar: 0,
      radius: 0,
      hidden,
    }
  }
  const barRatio = BAR_RATIO[p.crop.frame]
  const availW = W - pad * 2
  const availH = H - pad * 2
  const dw = Math.min(availW, availH / (c.h / c.w + barRatio))
  const dh = (dw * c.h) / c.w
  const bar = dw * barRatio
  const x = (W - dw) / 2
  const y = (H - dh - bar) / 2
  return {
    window: { x, y, w: dw, h: dh + bar },
    video: { x, y: y + bar, w: dw, h: dh },
    bar,
    radius: hidden ? 0 : p.crop.radius * Math.max(W, H),
    hidden,
  }
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  r: Rect,
  rad: number | number[],
) {
  ctx.beginPath()
  ctx.roundRect(r.x, r.y, r.w, r.h, rad)
}

/** Map a viewport-normalized point into cropped-video-normalized coordinates. */
function toCropped(p: Project, x: number, y: number) {
  const { top, right, bottom, left } = p.crop.inset
  return {
    x: (x - left) / Math.max(0.05, 1 - left - right),
    y: (y - top) / Math.max(0.05, 1 - top - bottom),
  }
}

export interface CameraView {
  scale: number
  /** Top-left of the visible region in unscaled canvas coordinates. */
  vx: number
  vy: number
}

export function computeCamera(
  p: Project,
  layout: Layout,
  W: number,
  H: number,
  t: number,
  camPath: CursorPath,
): CameraView {
  const z = zoomAt(p.zoom.segments, t, p.zoom.apply)
  if (!z.segment || z.scale <= 1.0001) return { scale: 1, vx: 0, vy: 0 }
  const target = z.segment.target
  let fx: number
  let fy: number
  if (target === "auto") {
    const c = sampleCursor(camPath, t)
    const n = toCropped(p, c.x, c.y)
    fx = clamp(n.x, 0, 1)
    fy = clamp(n.y, 0, 1)
  } else {
    fx = target.x
    fy = target.y
  }
  const s = z.scale
  const depth = Math.max(z.segment.depth, s)
  if (depth <= 1.0001) return { scale: 1, vx: 0, vy: 0 }
  // Target viewport at full depth, centred on the focus and clamped strictly
  // inside the window (= canvas for a hidden background). Clamping the *final*
  // rect first keeps the camera path straight when the focus is near an edge.
  const win = layout.window
  const tw = W / depth
  const th = H / depth
  const tcx =
    tw >= win.w
      ? win.x + win.w / 2
      : clamp(layout.video.x + fx * layout.video.w, win.x + tw / 2, win.x + win.w - tw / 2)
  const tcy =
    th >= win.h
      ? win.y + win.h / 2
      : clamp(layout.video.y + fy * layout.video.h, win.y + th / 2, win.y + win.h - th / 2)
  // Interpolate the viewport rect linearly from the full frame to the target
  // rect with the progress that matches the current scale exactly:
  //   k = (1 − 1/s) / (1 − 1/depth)  ⇒  width = W − k·(W − W/depth) = W/s.
  // Corners therefore move on straight lines in screen space (no parabolic
  // swoop that comes from lerping the focus point and then scaling).
  const k = (1 - 1 / s) / (1 - 1 / depth)
  const vw = W / s
  const vh = H / s
  const cx = W / 2 + (tcx - W / 2) * k
  const cy = H / 2 + (tcy - H / 2) * k
  // Strict clamp at the current scale: max offset from centre = dim·(s−1)/(2s).
  const mx = (W * (s - 1)) / (2 * s)
  const my = (H * (s - 1)) / (2 * s)
  const sx = clamp(cx, W / 2 - mx, W / 2 + mx)
  const sy = clamp(cy, H / 2 - my, H / 2 + my)
  return { scale: s, vx: sx - vw / 2, vy: sy - vh / 2 }
}

// macOS-like arrow, tip at (0,0), height 1.
const ARROW = (() => {
  if (typeof Path2D === "undefined") return null
  const p = new Path2D()
  p.moveTo(0, 0)
  p.lineTo(0, 0.8)
  p.lineTo(0.19, 0.63)
  p.lineTo(0.31, 0.92)
  p.lineTo(0.44, 0.86)
  p.lineTo(0.32, 0.58)
  p.lineTo(0.57, 0.58)
  p.closePath()
  return p
})()

/** Closed fist, centred on the pointer, roughly 1 unit tall. */
function drawGrabHand(ctx: CanvasRenderingContext2D, shadow: boolean) {
  const shapes = new Path2D()
  const palm = new Path2D()
  palm.roundRect(-0.38, -0.08, 0.76, 0.56, 0.16)
  shapes.addPath(palm)
  for (const cx of [-0.255, -0.085, 0.085, 0.255]) {
    const k = new Path2D()
    k.arc(cx, -0.1, 0.095, 0, Math.PI * 2)
    shapes.addPath(k)
  }
  const thumb = new Path2D()
  thumb.ellipse(-0.36, 0.2, 0.09, 0.17, -0.5, 0, Math.PI * 2)
  shapes.addPath(thumb)
  ctx.save()
  ctx.translate(0, -0.02)
  ctx.lineJoin = "round"
  ctx.lineCap = "round"
  if (shadow) {
    ctx.shadowColor = "rgba(0,0,0,0.35)"
    ctx.shadowBlur = 0.18
    ctx.shadowOffsetY = 0.06
  }
  ctx.lineWidth = 0.12
  ctx.strokeStyle = "#111"
  ctx.stroke(shapes)
  ctx.shadowColor = "transparent"
  ctx.fillStyle = "#fff"
  ctx.fill(shapes)
  // Finger separators.
  ctx.lineWidth = 0.035
  ctx.beginPath()
  for (const x of [-0.17, 0, 0.17]) {
    ctx.moveTo(x, -0.04)
    ctx.lineTo(x, 0.16)
  }
  ctx.stroke()
  ctx.restore()
}

function drawCursor(
  ctx: CanvasRenderingContext2D,
  p: Project,
  layout: Layout,
  t: number,
  path: CursorPath,
) {
  const cur = sampleCursor(path, t)
  const n = toCropped(p, cur.x, cur.y)
  if (n.x < -0.02 || n.y < -0.02 || n.x > 1.02 || n.y > 1.02) return
  const x = layout.video.x + n.x * layout.video.w
  const y = layout.video.y + n.y * layout.video.h
  let h = layout.video.w * CURSOR_SIZE[p.style.cursor.size]
  let press = 0
  for (const d of path.downs) {
    if (t >= d.start - 0.05 && t <= d.end + 0.15) {
      const k =
        t < d.start
          ? (t - d.start + 0.05) / 0.05
          : t > d.end
            ? 1 - (t - d.end) / 0.15
            : 1
      press = Math.max(press, clamp(k, 0, 1))
    }
  }
  h *= 1 - 0.15 * press
  ctx.save()
  ctx.translate(x, y)
  if (p.style.cursor.sway) ctx.rotate(clamp(cur.vx * 0.25, -0.4, 0.4))
  ctx.scale(h, h)
  const grabbing = path.holds.some((d) => t >= d.start + 0.18 && t <= d.end + 0.04)
  if (grabbing) {
    drawGrabHand(ctx, p.style.cursor.shadow)
    ctx.restore()
    return
  }
  if (p.style.cursor.shadow) {
    ctx.shadowColor = "rgba(0,0,0,0.35)"
    ctx.shadowBlur = h * 0.18
    ctx.shadowOffsetY = h * 0.06
  }
  ctx.lineJoin = "round"
  ctx.fillStyle = "#111"
  ctx.fill(ARROW!)
  ctx.shadowColor = "transparent"
  ctx.lineWidth = 0.075
  ctx.strokeStyle = "#fff"
  ctx.stroke(ARROW!)
  ctx.restore()
}

function drawClicks(
  ctx: CanvasRenderingContext2D,
  p: Project,
  layout: Layout,
  t: number,
  path: CursorPath,
) {
  if (p.style.click.style === "none") return
  const R = layout.video.w * CLICK_RADIUS[p.style.click.force]
  const DUR = 0.55
  for (const c of path.clicks) {
    if (t < c.t || t > c.t + DUR) continue
    const k = (t - c.t) / DUR
    const e = 1 - Math.pow(1 - k, 3)
    const pos = sampleCursor(path, c.t)
    const n = toCropped(p, pos.x, pos.y)
    const x = layout.video.x + n.x * layout.video.w
    const y = layout.video.y + n.y * layout.video.h
    ctx.save()
    ctx.globalAlpha = (1 - k) * 0.85
    if (p.style.click.style === "orb") {
      const g = ctx.createRadialGradient(x, y, 0, x, y, R * (0.35 + 0.65 * e))
      g.addColorStop(0, p.style.click.color + "ee")
      g.addColorStop(0.6, p.style.click.color + "88")
      g.addColorStop(1, p.style.click.color + "00")
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.arc(x, y, R * (0.35 + 0.65 * e), 0, Math.PI * 2)
      ctx.fill()
    } else {
      ctx.strokeStyle = p.style.click.color
      ctx.lineWidth = R * 0.12 * (1 - k * 0.5)
      ctx.beginPath()
      ctx.arc(x, y, R * (0.25 + 0.75 * e), 0, Math.PI * 2)
      ctx.stroke()
    }
    ctx.restore()
  }
}

function drawFrameBar(
  ctx: CanvasRenderingContext2D,
  p: Project,
  layout: Layout,
) {
  const { window: w, bar } = layout
  if (bar <= 0) return
  ctx.fillStyle = "#f3f3f5"
  ctx.fillRect(w.x, w.y, w.w, bar)
  ctx.fillStyle = "rgba(0,0,0,0.08)"
  ctx.fillRect(
    w.x,
    w.y + bar - Math.max(1, bar * 0.03),
    w.w,
    Math.max(1, bar * 0.03),
  )
  const r = bar * 0.17
  const colors = ["#ff5f57", "#febc2e", "#28c840"]
  colors.forEach((c, i) => {
    ctx.fillStyle = c
    ctx.beginPath()
    ctx.arc(w.x + bar * 0.62 + i * r * 3.1, w.y + bar / 2, r, 0, Math.PI * 2)
    ctx.fill()
  })
  if (p.crop.frame === "default") {
    const pillW = w.w * 0.36
    const pillH = bar * 0.6
    const px = w.x + (w.w - pillW) / 2
    const py = w.y + (bar - pillH) / 2
    ctx.fillStyle = "#e4e4e8"
    ctx.beginPath()
    ctx.roundRect(px, py, pillW, pillH, pillH / 2)
    ctx.fill()
    const label = hostOf(p.sources.pageUrl) || p.sources.pageTitle || p.name
    ctx.fillStyle = "#52525b"
    ctx.font = `500 ${Math.round(pillH * 0.52)}px Inter, system-ui, sans-serif`
    ctx.textAlign = "center"
    ctx.textBaseline = "middle"
    ctx.fillText(
      label.slice(0, 48),
      px + pillW / 2,
      py + pillH / 2 + pillH * 0.03,
      pillW * 0.9,
    )
    ctx.textAlign = "start"
  }
}

function hostOf(url?: string) {
  if (!url) return ""
  try {
    return new URL(url).host
  } catch {
    return ""
  }
}

function drawWebcam(
  ctx: CanvasRenderingContext2D,
  p: Project,
  W: number,
  H: number,
  cam: HTMLVideoElement,
  slot: { x: number; y: number; w: number } | undefined,
  tcam: number,
  /** 0..1 eased zoom amount; the bubble shrinks as the screen zooms in. */
  zoomAmount = 0,
) {
  if (cam.readyState < 2 || !cam.videoWidth) return
  const c = p.camera
  const m = Math.min(W, H)
  const crop = c.crop ?? { x: 0, y: 0, w: 1, h: 1 }
  const cropW = crop.w * cam.videoWidth
  const cropH = crop.h * cam.videoHeight
  const camAspect = cropW / cropH
  const aspect =
    c.edges === "circle" || c.aspect === "square"
      ? 1
      : c.aspect === "landscape"
        ? 4 / 3
        : c.aspect === "portrait"
          ? 3 / 4
          : camAspect
  let size =
    CAM_SIZE[c.size] * m * (c.shrinkOnZoom === false ? 1 : 1 - ZOOM_SHRINK * zoomAmount)
  let w = aspect >= 1 ? size * aspect : size
  let h = aspect >= 1 ? size : size / aspect
  let x: number
  let y: number
  if (slot) {
    // Side-by-side layout: fill the slot width, centred vertically.
    w = slot.w
    h = Math.min(w / aspect, H * 0.9)
    if (c.edges === "circle") w = h = Math.min(w, h)
    size = Math.min(w, h)
    x = slot.x + (slot.w - w) / 2
    y = (H - h) / 2
  } else {
    const margin = m * 0.035
    const col = c.position % 3
    const row = Math.floor(c.position / 3)
    x = col === 0 ? margin : col === 1 ? (W - w) / 2 : W - w - margin
    y = row === 0 ? margin : row === 1 ? (H - h) / 2 : H - h - margin
  }
  const r =
    c.edges === "circle"
      ? Math.min(w, h) / 2
      : c.edges === "rounded"
        ? Math.min(w, h) * 0.16
        : Math.min(w, h) * 0.02
  // Center-crop the camera frame to the target aspect.
  let sw = cropW
  let sh = cropH
  if (camAspect > aspect) sw = sh * aspect
  else sh = sw / aspect
  const sx = crop.x * cam.videoWidth + (cropW - sw) / 2
  const sy = crop.y * cam.videoHeight + (cropH - sh) / 2
  const mask = c.background !== "original" ? maskAt(p.id, tcam) : null
  const content = renderCamContent(cam, c, mask, { sx, sy, sw, sh }, w, h, size)
  if (mask && c.background === "remove") {
    // Person cut-out floats over the scene, no frame.
    ctx.save()
    if (c.shadow) {
      ctx.shadowColor = "rgba(0,0,0,0.4)"
      ctx.shadowBlur = size * 0.1
      ctx.shadowOffsetY = size * 0.02
    }
    ctx.drawImage(content, x, y, w, h)
    ctx.restore()
    return
  }
  ctx.save()
  if (c.shadow) {
    ctx.shadowColor = "rgba(0,0,0,0.4)"
    ctx.shadowBlur = size * 0.12
    ctx.shadowOffsetY = size * 0.03
    ctx.fillStyle = "#000"
    roundRect(ctx, { x, y, w, h }, r)
    ctx.fill()
    ctx.shadowColor = "transparent"
  }
  roundRect(ctx, { x, y, w, h }, r)
  ctx.clip()
  ctx.drawImage(content, x, y, w, h)
  ctx.restore()
  if (c.border) drawGlassBorder(ctx, { x, y, w, h }, r, Math.min(w, h) * 0.035)
}

/**
 * "Liquid glass" ring around a rounded rect (camera bubble / screen window):
 * a thin, mostly transparent band with a diagonal sheen, plus a bright
 * specular rim that fades toward the opposite corner and a faint dark edge.
 */
function drawGlassBorder(
  ctx: CanvasRenderingContext2D,
  r: Rect,
  radius: number,
  bw: number,
) {
  const outer = { x: r.x - bw, y: r.y - bw, w: r.w + bw * 2, h: r.h + bw * 2 }
  const outerR = radius + bw
  ctx.save()
  // Body: very light tint, a touch brighter at the top-left.
  ctx.beginPath()
  ctx.roundRect(outer.x, outer.y, outer.w, outer.h, outerR)
  ctx.roundRect(r.x, r.y, r.w, r.h, radius)
  const body = ctx.createLinearGradient(outer.x, outer.y, outer.x + outer.w, outer.y + outer.h)
  body.addColorStop(0, "rgba(255,255,255,0.30)")
  body.addColorStop(0.5, "rgba(255,255,255,0.08)")
  body.addColorStop(1, "rgba(255,255,255,0.20)")
  ctx.fillStyle = body
  ctx.fill("evenodd")
  const hair = Math.max(1, bw * 0.16)
  // Outer edge: faint shadow line for separation from the background.
  ctx.lineWidth = hair
  ctx.strokeStyle = "rgba(15,23,42,0.07)"
  roundRect(ctx, { x: outer.x + hair / 2, y: outer.y + hair / 2, w: outer.w - hair, h: outer.h - hair }, outerR)
  ctx.stroke()
  // Specular rim on the outer edge, brightest at the top-left and bottom-right.
  const rim = ctx.createLinearGradient(outer.x, outer.y, outer.x + outer.w, outer.y + outer.h)
  rim.addColorStop(0, "rgba(255,255,255,0.85)")
  rim.addColorStop(0.35, "rgba(255,255,255,0.12)")
  rim.addColorStop(0.65, "rgba(255,255,255,0.12)")
  rim.addColorStop(1, "rgba(255,255,255,0.6)")
  ctx.lineWidth = hair
  ctx.strokeStyle = rim
  roundRect(ctx, { x: outer.x + hair, y: outer.y + hair, w: outer.w - hair * 2, h: outer.h - hair * 2 }, outerR - hair)
  ctx.stroke()
  // Inner edge highlight where glass meets the content.
  ctx.lineWidth = hair * 0.8
  ctx.strokeStyle = "rgba(255,255,255,0.35)"
  roundRect(ctx, { x: r.x - hair * 0.4, y: r.y - hair * 0.4, w: r.w + hair * 0.8, h: r.h + hair * 0.8 }, radius + hair * 0.4)
  ctx.stroke()
  ctx.restore()
}

type AnyCanvas = OffscreenCanvas | HTMLCanvasElement
const makeCanvas = (w: number, h: number): AnyCanvas => {
  if (typeof OffscreenCanvas !== "undefined") return new OffscreenCanvas(w, h)
  const c = document.createElement("canvas")
  c.width = w
  c.height = h
  return c
}
const BLUR = { light: 0.025, moderate: 0.05, strong: 0.09 }

/** Camera pixels (cropped, flipped, optionally background-processed) at w x h. */
function renderCamContent(
  cam: HTMLVideoElement,
  c: Project["camera"],
  mask: AnyCanvas | null,
  src: { sx: number; sy: number; sw: number; sh: number },
  w: number,
  h: number,
  size: number,
): AnyCanvas {
  const cw = Math.max(1, Math.round(w))
  const ch = Math.max(1, Math.round(h))
  const out = makeCanvas(cw, ch)
  const o = out.getContext("2d") as CanvasRenderingContext2D
  const draw = (
    g: CanvasRenderingContext2D,
    img: CanvasImageSource,
    iw: number,
    ih: number,
  ) => {
    g.save()
    if (c.flip) {
      g.translate(cw, 0)
      g.scale(-1, 1)
    }
    const k = iw / cam.videoWidth
    const l = ih / cam.videoHeight
    g.drawImage(
      img,
      src.sx * k,
      src.sy * l,
      src.sw * k,
      src.sh * l,
      0,
      0,
      cw,
      ch,
    )
    g.restore()
  }
  if (!mask) {
    draw(o, cam, cam.videoWidth, cam.videoHeight)
    return out
  }
  const person = makeCanvas(cw, ch)
  const pg = person.getContext("2d") as CanvasRenderingContext2D
  draw(pg, cam, cam.videoWidth, cam.videoHeight)
  pg.globalCompositeOperation = "destination-in"
  pg.imageSmoothingQuality = "high"
  // Feather the matte so the cut-out edge is soft instead of jagged.
  pg.filter = `blur(${Math.max(0.6, cw * 0.004)}px)`
  draw(pg, mask, mask.width, mask.height)
  pg.filter = "none"
  if (c.background === "blur") {
    // Blur a slightly zoomed copy so the frame edge doesn't fade to transparent.
    const px = Math.max(1, size * BLUR[c.blur])
    o.filter = `blur(${px}px)`
    o.save()
    o.translate(cw / 2, ch / 2)
    o.scale(1.06, 1.06)
    o.translate(-cw / 2, -ch / 2)
    draw(o, cam, cam.videoWidth, cam.videoHeight)
    o.restore()
    o.filter = "none"
  }
  o.drawImage(person, 0, 0)
  return out
}

const TEXT_FONT = "Figtree, Inter, ui-sans-serif, system-ui, sans-serif"

/** Text segment overlay with a short fade in/out. */
function drawText(
  ctx: CanvasRenderingContext2D,
  tx: TextFx,
  W: number,
  H: number,
  t: number,
) {
  const lines = tx.text.split("\n").filter((l, i, a) => l || a.length === 1)
  if (!lines.join("").trim()) return
  const fade = Math.min(1, (t - tx.start) / 0.2, (tx.end - t) / 0.2)
  const size = tx.size * Math.min(W, H)
  ctx.save()
  ctx.globalAlpha = clamp(fade, 0, 1)
  ctx.font = `700 ${size}px ${TEXT_FONT}`
  ctx.textAlign = "center"
  ctx.textBaseline = "middle"
  const lh = size * 1.25
  const w = Math.max(...lines.map((l) => ctx.measureText(l).width))
  const h = lh * lines.length
  const cx = tx.x * W
  const cy = tx.y * H
  if (tx.background) {
    const px = size * 0.6
    const py = size * 0.35
    ctx.fillStyle = "rgba(10,10,14,0.72)"
    roundRect(ctx, { x: cx - w / 2 - px, y: cy - h / 2 - py, w: w + px * 2, h: h + py * 2 }, size * 0.45)
    ctx.fill()
  } else {
    ctx.shadowColor = "rgba(0,0,0,0.45)"
    ctx.shadowBlur = size * 0.3
    ctx.shadowOffsetY = size * 0.06
  }
  ctx.fillStyle = tx.color
  lines.forEach((l, i) => ctx.fillText(l, cx, cy - h / 2 + lh * (i + 0.5)))
  ctx.restore()
}

/**
 * Draw one output frame for source time `t`. Pure function of the project,
 * time, and media assets, so preview and export produce identical frames.
 */
export function compose(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  p: Project,
  t: number,
  assets: RenderAssets,
  opts: RenderOptions,
) {
  p = { ...p, camera: cameraAt(p.camera, t) }
  const cropFx = fxAt(p.segments ?? [], "crop", t)
  if (cropFx) p = { ...p, crop: { ...p.crop, inset: cropFx.inset } }
  const src = assets.screen
  src.prepare?.(t)
  const srcW = src.width
  const srcH = src.height
  ctx.save()
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  drawBackground(ctx, W, H, p.style.background, assets.bgImage as never)
  const layout = computeLayout(p, W, H, srcW, srcH)
  const cam = computeCamera(p, layout, W, H, t, assets.cameraPath)
  const hasCam = !!(opts.showCamera && p.camera.show && assets.webcam)
  const camLayout = hasCam
    ? cam.scale > 1.02
      ? p.camera.zoomedLayout
      : p.camera.restingLayout
    : "bubble"
  const split = camLayout !== "bubble" ? camLayout : null
  const SPLIT = 0.72
  let slot: { x: number; y: number; w: number } | undefined
  ctx.save()
  if (split) {
    const sceneW = W * SPLIT
    const sceneX = split === "split-right" ? 0 : W - sceneW
    ctx.beginPath()
    ctx.rect(sceneX, 0, sceneW, H)
    ctx.clip()
    ctx.translate(sceneX, (H * (1 - SPLIT)) / 2)
    ctx.scale(SPLIT, SPLIT)
    const pad = W * 0.025
    slot = {
      x: split === "split-right" ? sceneW + pad : pad,
      y: 0,
      w: W - sceneW - pad * 2,
    }
  }
  ctx.save()
  if (cam.scale > 1) {
    ctx.scale(cam.scale, cam.scale)
    ctx.translate(-cam.vx, -cam.vy)
  }
  const win = layout.window
  const rad = layout.radius
  if (!layout.hidden && p.crop.shadow) {
    ctx.save()
    ctx.shadowColor = "rgba(0,0,0,0.38)"
    ctx.shadowBlur = win.w * 0.04
    ctx.shadowOffsetY = win.w * 0.012
    ctx.fillStyle = "#111"
    roundRect(ctx, win, rad)
    ctx.fill()
    ctx.restore()
  }
  ctx.save()
  roundRect(ctx, win, rad)
  ctx.clip()
  ctx.fillStyle = "#0b0b0f"
  ctx.fillRect(win.x, win.y, win.w, win.h)
  drawFrameBar(ctx, p, layout)
  const img = src.image()
  if (img) {
    const { top, left } = p.crop.inset
    const c = croppedSize(p, srcW, srcH)
    ctx.imageSmoothingQuality = "high"
    ctx.drawImage(
      img,
      left * srcW,
      top * srcH,
      c.w,
      c.h,
      layout.video.x,
      layout.video.y,
      layout.video.w,
      layout.video.h,
    )
    // Blur segments: redraw a region of the screen through a blur filter.
    for (const b of allFxAt(p.segments ?? [], "blur", t)) {
      const v = layout.video
      const r = {
        x: v.x + b.rect.x * v.w,
        y: v.y + b.rect.y * v.h,
        w: b.rect.w * v.w,
        h: b.rect.h * v.h,
      }
      ctx.save()
      roundRect(ctx, r, Math.min(r.w, r.h) * 0.1)
      ctx.clip()
      ctx.filter = `blur(${Math.max(2, b.amount * v.w * 0.012)}px)`
      ctx.drawImage(img, left * srcW, top * srcH, c.w, c.h, v.x, v.y, v.w, v.h)
      ctx.restore()
    }
  }
  if (
    p.style.cursor.overlay &&
    assets.cursorPath.xs.length > 2 &&
    p.events.length > 0
  ) {
    drawClicks(ctx, p, layout, t, assets.cursorPath)
    drawCursor(ctx, p, layout, t, assets.cursorPath)
  }
  ctx.restore()
  if (!layout.hidden && p.crop.border)
    drawGlassBorder(ctx, win, rad, Math.max(2, Math.min(win.w, win.h) * 0.01))
  ctx.restore()
  if (split) ctx.restore()
  if (hasCam)
    drawWebcam(
      ctx,
      p,
      W,
      H,
      assets.webcam!,
      slot,
      t - p.sources.webcamOffset - p.camera.delay,
      zoomAt(p.zoom.segments, t, p.zoom.apply).amount,
    )
  if (opts.showCaptions && p.captions.settings.show)
    drawCaptions(ctx, p, W, H, t)
  ctx.restore()
}
