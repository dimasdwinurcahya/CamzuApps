import { editSection, useEditor } from '../../model/store'
import { denoiseModeOf, type AudioSettings } from '../../model/types'
import { LabeledSlider, Row, Section, Segmented, Select, Toggle } from '../ui'
import { useDenoisedUrl } from '../../media/denoise'
import { useEditorCtx } from '../context'

const pct = (v: number) => `${Math.round(v * 100)}%`

export function AudioPanel() {
  const p = useEditor((s) => s.project)!
  const a = p.audio
  const { media } = useEditorCtx()
  // Shares the cached result with the preview; shows progress while it runs.
  const mode = denoiseModeOf(a)
  const denoised = useDenoisedUrl(media.micBlob, mode)
  const set = (patch: Partial<AudioSettings>) => editSection('audio', (x) => ({ ...x, ...patch }))
  const hasClicks = p.events.some((e) => e.type === 'down')
  const hasAudio = !!p.sources.screen || !!p.sources.mic
  return (
    <Section title="Volume">
      {p.sources.screen && (
        <LabeledSlider label="System volume" value={a.system} min={0} max={1} format={pct} onChange={(system) => set({ system })} />
      )}
      {p.sources.mic && (
        <LabeledSlider label="Microphone volume" value={a.mic} min={0} max={1} format={pct} onChange={(mic) => set({ mic })} />
      )}
      {(
        <>
          <Toggle
            label="Denoise microphone"
            disabled={!p.sources.mic}
            hint={
              !p.sources.mic
                ? "This recording has no microphone track — turn on Microphone in the extension popup before recording"
                : denoised.busy
                ? mode === "ai"
                  ? `AI is cleaning up the audio… ${Math.round(denoised.progress * 100)}%`
                  : "Cleaning up the audio…"
                : undefined
            }
            checked={mode !== "off"}
            onChange={(on) => set({ denoise: on ? (mode === "off" ? "standard" : mode) : "off" })}
          />
          {mode !== "off" && !!p.sources.mic && (
            <div className="flex flex-col gap-1.5">
              <Segmented
                size="sm"
                value={mode}
                onChange={(denoise) => set({ denoise })}
                options={[
                  { value: "standard", label: "Standard" },
                  { value: "ai", label: "AI (RNNoise)" },
                ]}
              />
              <p className="text-xs leading-relaxed text-ink-faint">
                {mode === "ai"
                  ? "Neural network tuned for voice: also removes keyboard clicks, room noise and changing background sounds. Runs locally on this device."
                  : "Fast spectral cleanup for steady noise such as fans, hum and hiss."}
              </p>
              {denoised.error && <p className="text-xs text-red-600">{denoised.error}</p>}
            </div>
          )}
        </>
      )}
      {!hasAudio && <p className="text-[13px] text-ink-soft">This project has no recorded audio.</p>}
      <Row label="Click sound" hint={hasClicks ? undefined : 'Needs click data from an extension recording'}>
        <Select
          ariaLabel="Click sound"
          className="w-32"
          value={a.clickSound && hasClicks ? 'click' : 'none'}
          options={[
            { value: 'none', label: 'None' },
            { value: 'click', label: 'Mouse click' },
          ]}
          onChange={(v) => hasClicks && set({ clickSound: v === 'click' })}
        />
      </Row>
      <LabeledSlider
        label="Click sound volume"
        value={a.clickVolume}
        min={0}
        max={1}
        format={pct}
        onChange={(clickVolume) => set({ clickVolume })}
      />
    </Section>
  )
}
