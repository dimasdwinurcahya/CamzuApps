import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react"
import {
  Maximize,
  Minimize,
  Pause,
  Play,
  Repeat,
  SkipBack,
  SkipForward,
  StepBack,
  StepForward,
  Volume2,
  VolumeX,
} from "lucide-react"
import { useEditor } from "../model/store"
import { useEditorCtx } from "./context"
import { canvasAspect, compose } from "../engine/compose"
import { screenSourceFor, useCursorPaths } from "../media/assets"
import { formatTime } from "../model/timeline"
import { useDenoisedUrl } from "../media/denoise"
import { denoiseModeOf } from "../model/types"
import { cx, IconButton } from "./ui"

const PLAYER_H = 52
const GAP = 12

export function Preview() {
  const { playback, media } = useEditorCtx()
  const project = useEditor((s) => s.project)!
  const paths = useCursorPaths(project)
  const stageRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const screenRef = useRef<HTMLVideoElement>(null)
  const camRef = useRef<HTMLVideoElement>(null)
  const micRef = useRef<HTMLAudioElement>(null)
  const [box, setBox] = useState({ w: 0, h: 0 })
  const [fullscreen, setFullscreen] = useState(false)
  const [srcSize, setSrcSize] = useState({
    w: project.sources.width,
    h: project.sources.height,
  })

  useLayoutEffect(() => {
    const el = stageRef.current
    if (!el) return
    const ro = new ResizeObserver(([e]) =>
      setBox({ w: e.contentRect.width, h: e.contentRect.height }),
    )
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  useEffect(() => {
    const on = () =>
      setFullscreen(document.fullscreenElement === stageRef.current)
    document.addEventListener("fullscreenchange", on)
    return () => document.removeEventListener("fullscreenchange", on)
  }, [])

  const dMode = denoiseModeOf(project.audio)
  const denoised = useDenoisedUrl(media.micBlob, dMode)
  const micSrc = (dMode !== "off" && denoised.url) || media.micUrl
  useEffect(() => {
    playback.attach({
      screen: media.screenUrl ? screenRef.current : null,
      cam: media.webcamUrl ? camRef.current : null,
      mic: media.micUrl ? micRef.current : null,
    })
  }, [playback, media.screenUrl, media.webcamUrl, media.micUrl, micSrc])

  useEffect(
    () => setSrcSize({ w: project.sources.width, h: project.sources.height }),
    [project.sources.width, project.sources.height],
  )

  const aspect = canvasAspect(project, srcSize.w, srcSize.h)
  const availH = Math.max(80, box.h - PLAYER_H - GAP)
  const cw = Math.max(80, Math.min(box.w, availH * aspect))
  const ch = cw / aspect

  // Latest values for the render callback without re-subscribing every change.
  const latest = useRef({ project, paths, media, cw, ch })
  latest.current = { project, paths, media, cw, ch }
  const rafRef = useRef(0)

  const schedule = useRef(() => {
    cancelAnimationFrame(rafRef.current)
    rafRef.current = requestAnimationFrame(() => {
      const c = canvasRef.current
      if (!c) return
      const { project: p, paths: pp, media: m, cw: w, ch: h } = latest.current
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      const W = Math.round(w * dpr)
      const H = Math.round(h * dpr)
      if (c.width !== W || c.height !== H) {
        c.width = W
        c.height = H
      }
      const ctx = c.getContext("2d")
      const screen = screenSourceFor(
        m,
        m.screenUrl ? screenRef.current : null,
        p,
      )
      if (!ctx || !screen) return
      compose(
        ctx,
        W,
        H,
        p,
        playback.time,
        {
          screen,
          webcam: m.webcamUrl ? camRef.current : null,
          bgImage: m.bgImage,
          ...pp,
        },
        { showCamera: true, showCaptions: true },
      )
    })
  }).current

  useEffect(() => playback.subscribe(schedule), [playback, schedule])
  useEffect(schedule, [project, paths, media, cw, ch, schedule])

  const toggleFullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen()
    else stageRef.current?.requestFullscreen().catch(() => {})
  }

  return (
    <div
      ref={stageRef}
      className={cx(
        "relative min-h-0 flex-1",
        fullscreen && "bg-[#0b0d12] p-6",
      )}
    >
      <div
        className="absolute inset-0 flex flex-col items-center justify-center"
        style={{ gap: GAP }}
      >
        <canvas
          ref={canvasRef}
          onClick={() => playback.toggle()}
          className="block cursor-pointer rounded-[18px] shadow-[0_1px_2px_rgba(15,23,42,0.06),0_12px_32px_-12px_rgba(15,23,42,0.25)]"
          style={{ width: cw, height: ch }}
          aria-label="Video preview"
        />
        <PlayerBar
          width={Math.max(cw, 560)}
          onFullscreen={toggleFullscreen}
          fullscreen={fullscreen}
        />
      </div>
      <div className="hidden" aria-hidden>
        {media.screenUrl && (
          <video
            ref={screenRef}
            src={media.screenUrl}
            preload="auto"
            playsInline
            onLoadedMetadata={(e) => {
              const v = e.currentTarget
              if (v.videoWidth)
                setSrcSize({ w: v.videoWidth, h: v.videoHeight })
            }}
          />
        )}
        {media.webcamUrl && (
          <video
            ref={camRef}
            src={media.webcamUrl}
            preload="auto"
            playsInline
            muted
          />
        )}
        {media.micUrl && (
          <audio ref={micRef} src={micSrc ?? undefined} preload="auto" />
        )}
      </div>
    </div>
  )
}

function PlayerBar({
  width,
  onFullscreen,
  fullscreen,
}: {
  width: number
  onFullscreen: () => void
  fullscreen: boolean
}) {
  const { playback } = useEditorCtx()
  useSyncExternalStore(playback.subscribe, playback.getVersion)
  const project = useEditor((s) => s.project)!
  const d = project.duration
  const t = playback.time
  const pct = d ? (t / d) * 100 : 0
  return (
    <div
      className="flex shrink-0 items-center gap-1 rounded-2xl border border-line bg-surface px-2 shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
      style={{ width: Math.min(width, 1200), height: PLAYER_H }}
    >
      <IconButton
        title={playback.muted ? "Unmute" : "Mute"}
        onClick={() => playback.toggleMute()}
      >
        {playback.muted || playback.volume === 0 ? (
          <VolumeX size={17} />
        ) : (
          <Volume2 size={17} />
        )}
      </IconButton>
      <input
        type="range"
        aria-label="Preview volume"
        className="range w-16"
        min={0}
        max={1}
        step={0.01}
        value={playback.muted ? 0 : playback.volume}
        style={{
          ["--pct" as string]: `${(playback.muted ? 0 : playback.volume) * 100}%`,
        }}
        onChange={(e) => playback.setVolume(Number(e.target.value))}
      />
      <div className="mx-1 h-5 w-px bg-line" />
      <IconButton
        title="Go to start"
        onClick={() => playback.seek(project.trim.start)}
      >
        <SkipBack size={16} />
      </IconButton>
      <IconButton title="Previous frame (←)" onClick={() => playback.step(-1)}>
        <StepBack size={16} />
      </IconButton>
      <button
        type="button"
        aria-label={playback.playing ? "Pause" : "Play"}
        title={playback.playing ? "Pause (Space)" : "Play (Space)"}
        onClick={() => playback.toggle()}
        className="grid h-9 w-9 place-items-center rounded-full bg-ink text-surface transition-transform hover:scale-105 active:scale-95"
      >
        {playback.playing ? (
          <Pause size={16} fill="currentColor" />
        ) : (
          <Play size={16} fill="currentColor" className="ml-0.5" />
        )}
      </button>
      <IconButton title="Next frame (→)" onClick={() => playback.step(1)}>
        <StepForward size={16} />
      </IconButton>
      <IconButton
        title="Go to end"
        onClick={() => playback.seek(project.trim.end)}
      >
        <SkipForward size={16} />
      </IconButton>
      <div className="ml-2 font-mono text-[13px] whitespace-nowrap text-ink tabular-nums">
        {formatTime(t)}
        <span className="text-ink-faint"> / {formatTime(d)}</span>
      </div>
      <input
        type="range"
        aria-label="Seek"
        className="range mx-3 min-w-0 flex-1"
        min={0}
        max={d || 1}
        step={0.01}
        value={t}
        style={{ ["--pct" as string]: `${pct}%` }}
        onChange={(e) => playback.seek(Number(e.target.value))}
      />
      <select
        aria-label="Playback speed"
        value={playback.rate}
        onChange={(e) => playback.setRate(Number(e.target.value))}
        className="h-8 cursor-pointer rounded-lg bg-transparent px-1.5 text-[13px] font-semibold text-ink-soft outline-none hover:bg-fill"
      >
        {[0.5, 1, 1.5, 2].map((r) => (
          <option key={r} value={r}>
            {r}x
          </option>
        ))}
      </select>
      <IconButton
        title="Loop"
        active={playback.loop}
        onClick={() => playback.setLoop(!playback.loop)}
      >
        <Repeat size={16} />
      </IconButton>
      <IconButton
        title={fullscreen ? "Exit fullscreen" : "Fullscreen"}
        onClick={onFullscreen}
      >
        {fullscreen ? <Minimize size={16} /> : <Maximize size={16} />}
      </IconButton>
    </div>
  )
}
