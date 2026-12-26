import type { CursorEvent } from "../model/types"
import type { ScreenSource } from "./types"

/**
 * A deterministic, synthetic "screen recording" of a small analytics app.
 * Lets the editor (and export) run without any media so the preview shows the
 * auto-zoom, cursor and click effects immediately.
 */
export const DEMO_W = 1600
export const DEMO_H = 1000
export const DEMO_DURATION = 21

type Step = { t: number; x: number; y: number; click?: boolean; type?: string }

const TYPED = "Spring launch"
const NAV = ["Overview", "Analytics", "Customers", "Campaigns", "Settings"]
const NAV_Y = (i: number) => 140 + i * 48
const CHART = { x: 292, y: 324, w: 1276, h: 316 }
const POINTS = [32, 41, 38, 52, 47, 60, 58, 71, 84, 76, 88, 95]
const pointX = (i: number) =>
  CHART.x + 48 + ((CHART.w - 96) / (POINTS.length - 1)) * i
const pointY = (v: number) =>
  CHART.y + CHART.h - 40 - (v / 100) * (CHART.h - 110)

const T = {
  analytics: 3.0,
  point: 5.8,
  newBtn: 8.5,
  input: 9.7,
  typeStart: 10.1,
  create: 13.5,
  row: 16.0,
  overview: 18.4,
}

const STEPS: Step[] = [
  { t: 0, x: 980, y: 600 },
  { t: 1.2, x: 900, y: 560 },
  { t: T.analytics, x: 110, y: NAV_Y(1), click: true },
  { t: T.point, x: pointX(8), y: pointY(POINTS[8]), click: true },
  { t: T.newBtn, x: 1430, y: 36, click: true },
  { t: T.input, x: 640, y: 436, click: true },
  { t: 12.4, x: 760, y: 470 },
  { t: T.create, x: 982, y: 612, click: true },
  { t: T.row, x: 620, y: 740, click: true },
  { t: T.overview, x: 110, y: NAV_Y(0), click: true },
  { t: 19.6, x: 520, y: 520 },
  { t: DEMO_DURATION, x: 560, y: 540 },
]

const ease = (x: number) =>
  x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2

export function demoEvents(): CursorEvent[] {
  const ev: CursorEvent[] = []
  const hz = 60
  for (let i = 0; i < STEPS.length - 1; i++) {
    const a = STEPS[i]
    const b = STEPS[i + 1]
    // Dwell briefly after a click, then travel with an eased, slightly arced path.
    const dwell = a.click ? 0.35 : 0.1
    const t0 = a.t + dwell
    const t1 = Math.max(t0 + 0.2, b.t - 0.12)
    for (let t = a.t; t < b.t; t += 1 / hz) {
      const k = ease(Math.min(1, Math.max(0, (t - t0) / (t1 - t0))))
      const arc =
        Math.sin(k * Math.PI) * 0.06 * Math.hypot(b.x - a.x, b.y - a.y)
      const nx = -(b.y - a.y)
      const ny = b.x - a.x
      const nl = Math.hypot(nx, ny) || 1
      const x = a.x + (b.x - a.x) * k + (nx / nl) * arc
      const y = a.y + (b.y - a.y) * k + (ny / nl) * arc
      ev.push({
        t: +t.toFixed(4),
        x: x / DEMO_W,
        y: y / DEMO_H,
        type: "move",
        vw: DEMO_W,
        vh: DEMO_H,
      })
    }
  }
  for (const s of STEPS) {
    if (!s.click) continue
    ev.push({
      t: s.t,
      x: s.x / DEMO_W,
      y: s.y / DEMO_H,
      type: "down",
      vw: DEMO_W,
      vh: DEMO_H,
    })
    ev.push({
      t: s.t + 0.09,
      x: s.x / DEMO_W,
      y: s.y / DEMO_H,
      type: "up",
      vw: DEMO_W,
      vh: DEMO_H,
    })
  }
  ;[...TYPED].forEach((ch, i) => {
    ev.push({
      t: T.typeStart + i * 0.15,
      x: 640 / DEMO_W,
      y: 436 / DEMO_H,
      type: "key",
      key: ch,
    })
  })
  return ev.sort((a, b) => a.t - b.t)
}

const FONT =
  "Inter, ui-sans-serif, system-ui, -apple-system, Segoe UI, sans-serif"
const INK = "#18181b"
const MUTED = "#71717a"
const LINE = "#e4e4e7"
const ACCENT = "#16a34a"

function rr(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
}

function text(
  ctx: CanvasRenderingContext2D,
  s: string,
  x: number,
  y: number,
  size: number,
  color = INK,
  weight = 400,
) {
  ctx.font = `${weight} ${size}px ${FONT}`
  ctx.fillStyle = color
  ctx.fillText(s, x, y)
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v))

export class DemoScreen implements ScreenSource {
  width = DEMO_W
  height = DEMO_H
  private canvas: HTMLCanvasElement | OffscreenCanvas
  private ctx: CanvasRenderingContext2D
  private lastT = -1
  private events = demoEvents().filter((e) => e.type === "move")

  constructor() {
    this.canvas =
      typeof OffscreenCanvas !== "undefined"
        ? new OffscreenCanvas(DEMO_W, DEMO_H)
        : Object.assign(document.createElement("canvas"), {
            width: DEMO_W,
            height: DEMO_H,
          })
    this.ctx = (this.canvas.getContext("2d") as CanvasRenderingContext2D)
  }

  image = () => this.canvas as CanvasImageSource

  private cursorAt(t: number) {
    const ev = this.events
    let lo = 0
    let hi = ev.length - 1
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1
      if (ev[mid].t <= t) lo = mid
      else hi = mid - 1
    }
    const e = ev[lo]
    return { x: e.x * DEMO_W, y: e.y * DEMO_H }
  }

  prepare = (t: number) => {
    const q = Math.round(t * 60) / 60
    if (q === this.lastT) return
    this.lastT = q
    this.render(q)
  }

  private render(t: number) {
    const ctx = this.ctx
    const cur = this.cursorAt(t)
    const hover = (x: number, y: number, w: number, h: number) =>
      cur.x >= x && cur.x <= x + w && cur.y >= y && cur.y <= y + h
    const view = t >= T.analytics && t < T.overview ? 1 : 0
    const modalOpen = t >= T.newBtn && t < T.create
    const created = t >= T.create

    ctx.fillStyle = "#ffffff"
    ctx.fillRect(0, 0, DEMO_W, DEMO_H)
    ctx.textBaseline = "middle"

    // Sidebar
    ctx.fillStyle = "#fafafa"
    ctx.fillRect(0, 0, 260, DEMO_H)
    ctx.fillStyle = LINE
    ctx.fillRect(259, 0, 1, DEMO_H)
    rr(ctx, 28, 22, 30, 30, 8)
    ctx.fillStyle = ACCENT
    ctx.fill()
    text(ctx, "Northwind", 70, 38, 19, INK, 700)
    text(ctx, "WORKSPACE", 28, 100, 12, "#a1a1aa", 600)
    NAV.forEach((label, i) => {
      const y = NAV_Y(i)
      const active = i === view
      const hov = hover(16, y - 20, 228, 40)
      if (active || hov) {
        rr(ctx, 16, y - 20, 228, 40, 10)
        ctx.fillStyle = active ? "#dcfce7" : "#f4f4f5"
        ctx.fill()
      }
      rr(ctx, 32, y - 8, 16, 16, 4)
      ctx.fillStyle = active ? ACCENT : "#a1a1aa"
      ctx.fill()
      text(
        ctx,
        label,
        62,
        y + 1,
        16,
        active ? "#14532d" : "#3f3f46",
        active ? 600 : 500,
      )
    })
    rr(ctx, 16, 880, 228, 92, 14)
    ctx.fillStyle = "#f4f4f5"
    ctx.fill()
    text(ctx, "Storage", 32, 906, 14, INK, 600)
    rr(ctx, 32, 926, 196, 8, 4)
    ctx.fillStyle = LINE
    ctx.fill()
    rr(ctx, 32, 926, 128, 8, 4)
    ctx.fillStyle = ACCENT
    ctx.fill()
    text(ctx, "6.4 GB of 10 GB", 32, 952, 13, MUTED)

    // Header
    ctx.fillStyle = LINE
    ctx.fillRect(260, 72, DEMO_W - 260, 1)
    rr(ctx, 292, 18, 400, 36, 10)
    ctx.fillStyle = "#f4f4f5"
    ctx.fill()
    text(ctx, "Search campaigns, people…", 324, 37, 15, "#a1a1aa")
    ctx.strokeStyle = "#a1a1aa"
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.arc(307, 35, 6, 0, Math.PI * 2)
    ctx.stroke()
    const btnHover = hover(1340, 16, 180, 40)
    rr(ctx, 1340, 16, 180, 40, 10)
    ctx.fillStyle =
      btnHover || (t >= T.newBtn - 0.05 && t < T.newBtn + 0.12)
        ? "#15803d"
        : ACCENT
    ctx.fill()
    text(ctx, "+  New campaign", 1364, 37, 15, "#fff", 600)
    ctx.beginPath()
    ctx.arc(1562, 36, 18, 0, Math.PI * 2)
    ctx.fillStyle = "#fde68a"
    ctx.fill()
    text(ctx, "JD", 1551, 37, 13, "#92400e", 700)

    // Title
    text(ctx, view === 1 ? "Analytics" : "Overview", 292, 118, 30, INK, 700)
    text(
      ctx,
      view === 1
        ? "Conversion performance over the last 12 weeks"
        : "Welcome back — here is what happened this week",
      292,
      152,
      16,
      MUTED,
    )

    // KPI cards
    const grow = clamp01(t / 1.2)
    const kpis =
      view === 1
        ? [
            ["Conversion", `${(4.8 * grow).toFixed(1)}%`, "+0.6%"],
            ["Avg. order", `$${Math.round(86 * grow)}`, "+$4"],
            ["Sessions", `${Math.round(128 * grow)}k`, "+12%"],
            ["Bounce rate", "31%", "-3%"],
          ]
        : [
            ["Revenue", `$${(48.2 * grow).toFixed(1)}k`, "+18%"],
            [
              "Active users",
              `${Math.round(9214 * grow).toLocaleString("en-US")}`,
              "+7%",
            ],
            ["Campaigns", created ? "13" : "12", created ? "+1" : "0"],
            ["NPS", `${Math.round(62 * grow)}`, "+4"],
          ]
    kpis.forEach(([label, value, delta], i) => {
      const x = 292 + i * 324
      rr(ctx, x, 180, 304, 120, 16)
      ctx.fillStyle = "#fff"
      ctx.fill()
      ctx.strokeStyle = LINE
      ctx.lineWidth = 1
      ctx.stroke()
      text(ctx, label, x + 24, 212, 15, MUTED, 500)
      text(ctx, value, x + 24, 256, 32, INK, 700)
      rr(ctx, x + 220, 244, 60, 26, 13)
      ctx.fillStyle = delta.startsWith("-") ? "#fee2e2" : "#dcfce7"
      ctx.fill()
      text(
        ctx,
        delta,
        x + 232,
        258,
        13,
        delta.startsWith("-") ? "#b91c1c" : "#15803d",
        600,
      )
    })

    // Chart
    rr(ctx, CHART.x, CHART.y, CHART.w, CHART.h, 16)
    ctx.fillStyle = "#fff"
    ctx.fill()
    ctx.strokeStyle = LINE
    ctx.stroke()
    text(
      ctx,
      view === 1 ? "Weekly conversions" : "Revenue by week",
      CHART.x + 24,
      CHART.y + 34,
      17,
      INK,
      600,
    )
    for (let g = 0; g < 4; g++) {
      const gy = CHART.y + 80 + g * ((CHART.h - 120) / 3)
      ctx.fillStyle = "#f4f4f5"
      ctx.fillRect(CHART.x + 24, gy, CHART.w - 48, 1)
    }
    if (view === 1) {
      const reveal = clamp01((t - T.analytics) / 0.8)
      ctx.save()
      ctx.beginPath()
      ctx.rect(CHART.x, CHART.y, 48 + (CHART.w - 48) * reveal, CHART.h)
      ctx.clip()
      ctx.beginPath()
      POINTS.forEach((v, i) =>
        i ? ctx.lineTo(pointX(i), pointY(v)) : ctx.moveTo(pointX(i), pointY(v)),
      )
      ctx.lineTo(pointX(POINTS.length - 1), CHART.y + CHART.h - 40)
      ctx.lineTo(pointX(0), CHART.y + CHART.h - 40)
      ctx.closePath()
      const g = ctx.createLinearGradient(0, CHART.y + 60, 0, CHART.y + CHART.h)
      g.addColorStop(0, "rgba(22,163,74,0.28)")
      g.addColorStop(1, "rgba(22,163,74,0)")
      ctx.fillStyle = g
      ctx.fill()
      ctx.beginPath()
      POINTS.forEach((v, i) =>
        i ? ctx.lineTo(pointX(i), pointY(v)) : ctx.moveTo(pointX(i), pointY(v)),
      )
      ctx.strokeStyle = ACCENT
      ctx.lineWidth = 3
      ctx.stroke()
      POINTS.forEach((v, i) => {
        const sel = i === 8 && t >= T.point
        ctx.beginPath()
        ctx.arc(pointX(i), pointY(v), sel ? 8 : 5, 0, Math.PI * 2)
        ctx.fillStyle = "#fff"
        ctx.fill()
        ctx.strokeStyle = ACCENT
        ctx.lineWidth = 3
        ctx.stroke()
      })
      ctx.restore()
      if (t >= T.point) {
        const a = clamp01((t - T.point) / 0.2)
        const px = pointX(8)
        const py = pointY(POINTS[8])
        ctx.globalAlpha = a
        rr(ctx, px - 90, py - 92, 180, 66, 12)
        ctx.fillStyle = INK
        ctx.fill()
        text(ctx, "Week 9", px - 72, py - 70, 13, "#a1a1aa", 500)
        text(ctx, "8.4% conv.  ↑ 10%", px - 72, py - 46, 16, "#fff", 600)
        ctx.globalAlpha = 1
      }
    } else {
      const bw = (CHART.w - 96) / POINTS.length - 18
      POINTS.forEach((v, i) => {
        const h = (v / 100) * (CHART.h - 110) * clamp01(grow * 1.2 - i * 0.02)
        const x = CHART.x + 48 + i * ((CHART.w - 96) / POINTS.length) + 9
        rr(ctx, x, CHART.y + CHART.h - 40 - h, bw, h, 6)
        ctx.fillStyle = i === POINTS.length - 1 ? ACCENT : "#bbf7d0"
        ctx.fill()
      })
    }

    // Table
    const TY = 664
    rr(ctx, 292, TY, 1276, 304, 16)
    ctx.fillStyle = "#fff"
    ctx.fill()
    ctx.strokeStyle = LINE
    ctx.stroke()
    const cols = [316, 760, 1000, 1240]
    ;["Campaign", "Channel", "Status", "Budget"].forEach((h, i) =>
      text(ctx, h, cols[i], TY + 26, 13, MUTED, 600),
    )
    const rows: [string, string, string, string][] = [
      ["Black Friday teaser", "Email", "Active", "$12,400"],
      ["Onboarding nurture", "In-app", "Active", "$3,200"],
      ["Winter webinar", "Social", "Paused", "$5,800"],
      ["Referral boost", "Email", "Draft", "$1,500"],
    ]
    if (created) rows.unshift([TYPED, "Social", "Draft", "$0"])
    rows.slice(0, 4).forEach((r, i) => {
      const y = TY + 48 + i * 62
      const isNew = created && i === 0
      const selected = isNew && t >= T.row
      const flash = isNew ? clamp01(1 - (t - T.create) / 2.5) : 0
      if (selected || flash > 0 || hover(300, y, 1260, 62)) {
        rr(ctx, 300, y + 4, 1260, 54, 10)
        ctx.fillStyle = selected
          ? "#dcfce7"
          : flash > 0
            ? `rgba(187,247,208,${flash})`
            : "#fafafa"
        ctx.fill()
      }
      ctx.fillStyle = "#f4f4f5"
      ctx.fillRect(316, y, 1228, 1)
      text(ctx, r[0], cols[0], y + 31, 16, INK, 600)
      text(ctx, r[1], cols[1], y + 31, 15, "#3f3f46")
      const sc =
        r[2] === "Active"
          ? ["#dcfce7", "#15803d"]
          : r[2] === "Paused"
            ? ["#fef3c7", "#b45309"]
            : ["#f4f4f5", "#52525b"]
      rr(ctx, cols[2], y + 18, 70, 26, 13)
      ctx.fillStyle = sc[0]
      ctx.fill()
      text(ctx, r[2], cols[2] + 13, y + 32, 13, sc[1], 600)
      text(ctx, r[3], cols[3], y + 31, 15, "#3f3f46", 500)
    })

    // Modal
    if (modalOpen || (t >= T.create && t < T.create + 0.2)) {
      const a = modalOpen
        ? clamp01((t - T.newBtn) / 0.2)
        : 1 - clamp01((t - T.create) / 0.2)
      ctx.globalAlpha = a
      ctx.fillStyle = "rgba(9,9,11,0.35)"
      ctx.fillRect(0, 0, DEMO_W, DEMO_H)
      const dy = (1 - a) * 16
      ctx.save()
      ctx.shadowColor = "rgba(0,0,0,0.25)"
      ctx.shadowBlur = 40
      rr(ctx, 520, 300 + dy, 560, 360, 20)
      ctx.fillStyle = "#fff"
      ctx.fill()
      ctx.restore()
      text(ctx, "New campaign", 552, 346 + dy, 22, INK, 700)
      text(ctx, "Name", 552, 392 + dy, 14, MUTED, 600)
      const focused = t >= T.input
      rr(ctx, 552, 410 + dy, 496, 50, 10)
      ctx.fillStyle = "#fff"
      ctx.fill()
      ctx.lineWidth = focused ? 2 : 1
      ctx.strokeStyle = focused ? ACCENT : LINE
      ctx.stroke()
      const n =
        t < T.typeStart
          ? 0
          : Math.min(TYPED.length, Math.floor((t - T.typeStart) / 0.15) + 1)
      const typed = TYPED.slice(0, n)
      text(
        ctx,
        typed || (focused ? "" : "e.g. Summer sale"),
        570,
        436 + dy,
        17,
        typed ? INK : "#a1a1aa",
        500,
      )
      if (focused && Math.floor(t * 2) % 2 === 0) {
        ctx.font = `500 17px ${FONT}`
        const w = ctx.measureText(typed).width
        ctx.fillStyle = INK
        ctx.fillRect(571 + w, 423 + dy, 2, 26)
      }
      text(ctx, "Channel", 552, 494 + dy, 14, MUTED, 600)
      ;["Email", "Social", "In-app"].forEach((c, i) => {
        const x = 552 + i * 112
        rr(ctx, x, 512 + dy, 100, 38, 19)
        ctx.fillStyle = i === 1 ? "#dcfce7" : "#f4f4f5"
        ctx.fill()
        text(ctx, c, x + 26, 532 + dy, 14, i === 1 ? "#15803d" : "#3f3f46", 600)
      })
      rr(ctx, 800, 590 + dy, 100, 44, 10)
      ctx.fillStyle = "#f4f4f5"
      ctx.fill()
      text(ctx, "Cancel", 824, 613 + dy, 15, "#3f3f46", 600)
      rr(ctx, 916, 590 + dy, 132, 44, 10)
      ctx.fillStyle = hover(916, 590, 132, 44) ? "#15803d" : ACCENT
      ctx.fill()
      text(ctx, "Create", 954, 613 + dy, 15, "#fff", 600)
      ctx.globalAlpha = 1
    }

    // Toast
    if (t >= T.create + 0.2 && t < T.create + 3.2) {
      const k = t - T.create - 0.2
      const a = clamp01(k / 0.25) * clamp01((3 - k) / 0.3)
      ctx.globalAlpha = a
      ctx.save()
      ctx.shadowColor = "rgba(0,0,0,0.18)"
      ctx.shadowBlur = 24
      rr(ctx, 1240, 92 + (1 - a) * -10, 328, 60, 14)
      ctx.fillStyle = INK
      ctx.fill()
      ctx.restore()
      ctx.beginPath()
      ctx.arc(1268, 122, 10, 0, Math.PI * 2)
      ctx.fillStyle = "#22c55e"
      ctx.fill()
      text(ctx, `“${TYPED}” created`, 1290, 123, 15, "#fff", 600)
      ctx.globalAlpha = 1
    }
  }
}
