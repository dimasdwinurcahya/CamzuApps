import type { Project } from "../model/types"
import { keptRanges } from "../model/timeline"
import { gainAt, rateAt } from "../model/segments"
import { playClick } from "./audio"

/**
 * Owns the preview clock. With a screen video, the video element is the master
 * clock (keeps audio in sync); otherwise (demo) a rAF clock is used. Webcam and
 * mic elements are slaved to the master with drift correction.
 */
export class Playback {
  time = 0
  playing = false
  rate = 1
  loop = false
  volume = 1
  muted = false
  version = 0

  private screen: HTMLVideoElement | null = null
  private cam: HTMLVideoElement | null = null
  private mic: HTMLAudioElement | null = null
  private project: Project | null = null
  private raf = 0
  private lastNow = 0
  private listeners = new Set<() => void>()
  private cleanup: (() => void)[] = []

  subscribe = (fn: () => void) => {
    this.listeners.add(fn)
    return () => {
      this.listeners.delete(fn)
    }
  }
  getVersion = () => this.version

  private emit() {
    this.version++
    this.listeners.forEach((l) => l())
  }

  attach(els: {
    screen: HTMLVideoElement | null
    cam: HTMLVideoElement | null
    mic: HTMLAudioElement | null
  }) {
    this.cleanup.forEach((c) => c())
    this.cleanup = []
    this.pause()
    this.screen = els.screen
    this.cam = els.cam
    this.mic = els.mic
    for (const el of [els.screen, els.cam, els.mic]) {
      if (!el) continue
      const on = () => this.emit()
      el.addEventListener("seeked", on)
      el.addEventListener("loadeddata", on)
      this.cleanup.push(() => {
        el.removeEventListener("seeked", on)
        el.removeEventListener("loadeddata", on)
      })
    }
    this.applyVolumes()
    this.seek(this.time)
  }

  setProject(p: Project | null) {
    const prevId = this.project?.id
    this.project = p
    if (p && p.id !== prevId) {
      this.pause()
      this.time = p.trim.start
    }
    this.applyVolumes()
    this.syncSlaves(true)
  }

  /** Speed/volume from timeline segments at the current time. */
  private segRate = 1
  private segGain = 1

  private applySegmentFx() {
    const p = this.project
    if (!p) return
    const r = rateAt(p, this.time)
    const g = gainAt(p, this.time)
    if (r !== this.segRate) {
      this.segRate = r
      for (const el of [this.screen, this.cam, this.mic])
        if (el) el.playbackRate = this.rate * r
    }
    if (g !== this.segGain) {
      this.segGain = g
      this.applyVolumes()
    }
  }

  private applyVolumes() {
    const p = this.project
    const m = (this.muted ? 0 : this.volume) * this.segGain
    if (this.screen)
      this.screen.volume = Math.min(1, (p?.audio.system ?? 1) * m)
    if (this.mic) this.mic.volume = Math.min(1, (p?.audio.mic ?? 1) * m)
    if (this.cam) this.cam.muted = true
  }

  setVolume(v: number) {
    this.volume = v
    this.muted = v === 0
    this.applyVolumes()
    this.emit()
  }
  toggleMute() {
    this.muted = !this.muted
    this.applyVolumes()
    this.emit()
  }
  setRate(r: number) {
    this.rate = r
    for (const el of [this.screen, this.cam, this.mic])
      if (el) el.playbackRate = r * this.segRate
    this.emit()
  }
  setLoop(l: boolean) {
    this.loop = l
    this.emit()
  }

  get duration() {
    return this.project?.duration ?? 0
  }

  play() {
    const p = this.project
    if (!p || this.playing) return
    if (this.time >= p.trim.end - 0.05 || this.time < p.trim.start)
      this.seek(p.trim.start)
    this.playing = true
    this.lastNow = performance.now()
    if (this.screen) {
      this.screen.playbackRate = this.rate * this.segRate
      this.screen.play().catch(() => this.pause())
    }
    this.syncSlaves(true)
    cancelAnimationFrame(this.raf)
    this.raf = requestAnimationFrame(this.tick)
    this.emit()
  }

  pause() {
    this.playing = false
    cancelAnimationFrame(this.raf)
    for (const el of [this.screen, this.cam, this.mic]) el?.pause()
    this.emit()
  }

  toggle() {
    if (this.playing) this.pause()
    else this.play()
  }

  seek(t: number) {
    const d = this.duration
    this.time = Math.max(0, Math.min(d || t, t))
    if (this.screen && Math.abs(this.screen.currentTime - this.time) > 0.001)
      this.screen.currentTime = this.time
    this.applySegmentFx()
    this.syncSlaves(true)
    this.emit()
  }

  step(frames: number, fps = 30) {
    this.pause()
    this.seek(this.time + frames / fps)
  }

  private syncSlaves(force: boolean) {
    const p = this.project
    if (!p) return
    const pairs: [HTMLMediaElement | null, number][] = [
      [this.cam, this.time - p.sources.webcamOffset - p.camera.delay],
      [this.mic, this.time - p.sources.micOffset],
    ]
    for (const [el, target] of pairs) {
      if (!el) continue
      const dur = Number.isFinite(el.duration) ? el.duration : Infinity
      const inRange = target >= 0 && target < dur
      if (!inRange) {
        if (!el.paused) el.pause()
        const clampT = Math.max(
          0,
          Math.min(target, Number.isFinite(dur) ? dur - 0.05 : 0),
        )
        if (force && Math.abs(el.currentTime - clampT) > 0.05)
          el.currentTime = clampT
        continue
      }
      if (force || Math.abs(el.currentTime - target) > 0.25)
        el.currentTime = target
      if (this.playing && el.paused) {
        el.playbackRate = this.rate * this.segRate
        el.play().catch(() => {})
      }
      if (!this.playing && !el.paused) el.pause()
    }
  }

  private tick = (now: number) => {
    const p = this.project
    if (!this.playing || !p) return
    const prev = this.time
    if (this.screen) {
      this.time = this.screen.currentTime
    } else {
      this.time += ((now - this.lastNow) / 1000) * this.rate * this.segRate
    }
    this.lastNow = now

    // Skip removed regions.
    const ranges = keptRanges(p)
    const inside = ranges.find(([a, b]) => this.time >= a && this.time < b)
    if (!inside) {
      const next = ranges.find(([a]) => a > this.time)
      if (next) {
        this.seek(next[0])
      } else if (this.loop && ranges.length) {
        this.seek(ranges[0][0])
      } else {
        this.time = Math.min(this.time, p.trim.end)
        this.pause()
        return
      }
    }

    if (
      p.audio.clickSound &&
      !this.muted &&
      this.time > prev &&
      this.time - prev < 0.5
    ) {
      for (const e of p.events) {
        if (e.type === "down" && e.t > prev && e.t <= this.time)
          playClick(p.audio.clickVolume * this.volume)
      }
    }
    this.applySegmentFx()
    this.syncSlaves(false)
    this.emit()
    this.raf = requestAnimationFrame(this.tick)
  }

  dispose() {
    this.pause()
    this.cleanup.forEach((c) => c())
    this.listeners.clear()
  }
}
