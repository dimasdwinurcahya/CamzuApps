import type { Caption, Project } from "../model/types"
import { captionAt } from "../captions/group"

const SIZE = { small: 0.04, medium: 0.054, large: 0.07 }
const FONT = "Figtree, Inter, ui-sans-serif, system-ui, sans-serif"

interface Token {
  text: string
  start?: number
  end?: number
  width: number
}

function tokens(ctx: CanvasRenderingContext2D, c: Caption): Token[] {
  const src = c.words?.length ? c.words : c.text.split(/\s+/).filter(Boolean).map((text) => ({ text }))
  return src.map((w) => ({ ...w, width: ctx.measureText(w.text).width }))
}

function wrap(toks: Token[], space: number, maxW: number) {
  const lines: Token[][] = [[]]
  let lw = 0
  for (const t of toks) {
    const line = lines[lines.length - 1]
    const add = (line.length ? space : 0) + t.width
    if (line.length && lw + add > maxW) {
      lines.push([t])
      lw = t.width
    } else {
      line.push(t)
      lw += add
    }
  }
  return lines
}

/** Draw the caption under source time `t` (no-op when none is active). */
export function drawCaptions(ctx: CanvasRenderingContext2D, p: Project, W: number, H: number, t: number) {
  const s = p.captions.settings
  const cap = captionAt(p.captions.items, t)
  if (!cap || !cap.text.trim()) return
  const size = Math.max(10, Math.min(W, H) * SIZE[s.size] * (W >= H ? 1 : 1.1))
  ctx.save()
  ctx.font = `700 ${size}px ${FONT}`
  ctx.textBaseline = "middle"
  ctx.lineJoin = "round"
  const space = ctx.measureText(" ").width
  const toks = tokens(ctx, cap)
  const lines = wrap(toks, space, W * 0.78)
  const lineH = size * 1.28
  const padX = size * 0.6
  const padY = size * 0.32
  const widths = lines.map((l) => l.reduce((sum, tk, i) => sum + tk.width + (i ? space : 0), 0))
  const blockW = Math.max(...widths) + padX * 2
  const blockH = lines.length * lineH + padY * 2
  const margin = H * 0.06
  const y0 = s.position === "top" ? margin : H - margin - blockH
  const timed = !!cap.words?.length

  if (s.background) {
    ctx.fillStyle = s.background + "d9"
    ctx.beginPath()
    ctx.roundRect((W - blockW) / 2, y0, blockW, blockH, size * 0.4)
    ctx.fill()
  }

  lines.forEach((line, li) => {
    let x = (W - widths[li]) / 2
    const y = y0 + padY + lineH * (li + 0.5)
    for (const tk of line) {
      const active = timed ? tk.start !== undefined && t >= tk.start && t < (tk.end ?? tk.start + 0.3) : s.fallbackActive
      const fill = active ? s.activeFill : s.fill
      const stroke = active ? s.activeStroke : s.stroke
      if (stroke) {
        ctx.strokeStyle = stroke
        ctx.lineWidth = size * 0.16
        ctx.strokeText(tk.text, x, y)
      }
      ctx.fillStyle = fill
      ctx.fillText(tk.text, x, y)
      x += tk.width + space
    }
  })
  ctx.restore()
}
