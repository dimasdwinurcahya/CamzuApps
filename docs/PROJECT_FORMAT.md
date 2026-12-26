# Camzu project format (v1)

Shared contract between the web/extension editor and any future native app (e.g. a Swift app using ScreenCaptureKit). Source of truth: `src/model/types.ts`.

## Project JSON

- All times are seconds on the **source** timeline (the raw screen recording).
- Cursor coordinates are normalized `0..1` relative to the captured viewport; `vw`/`vh` keep the CSS viewport size for reference.
- `sources.screen | webcam | mic` are blob keys. In the browser they live in IndexedDB (`cursorful` DB, `blobs` store).
- `sources.webcamOffset` / `micOffset`: seconds each track started after the screen track. Webcam time = `t - webcamOffset - camera.delay`.
- `trim` + `cuts` define the kept ranges; export lays them end-to-end (`src/model/timeline.ts`).
- `zoom.segments[]`: `{ start, end, depth, target: 'auto' | {x, y}, track, auto? }`. `auto: true` marks generated segments (regenerating replaces only those).

## `.camzu` bundle

```
"CURSORFUL1\n" | u32 LE manifest length | manifest JSON | blob bytes…
manifest = { project, blobs: [{ key, type, offset, size }] }   // offset relative to the first blob byte
```

## Auto zoom (`src/zoom/autoZoom.ts`)

1. Each `down` event gets a window `[t - 0.75s, t + 1.6s]`, clamped to the recording.
2. A click is merged into the previous window when it starts < 2 s after it ends **and** is < 0.3 (normalized) away.
3. A distant click that starts before the previous window ends cuts the previous one at its start, so segments touch and the camera pans instead of dipping out.
4. Minimum length 1.2 s (never extending into the next segment).
5. Zoom amount per segment: ease-in-out cubic ramp over `min(0.45s, len/2)` at both ends; touching segments hold full zoom across the boundary.

## Camera (`src/engine/compose.ts → computeCamera`)

- Focus follows a spring-smoothed cursor path (stiffness 18, damping 8.5, sampled at 120 Hz) or a fixed point.
- Visible rect = canvas / scale, centered on the focus and clamped to bounds that blend from the full canvas (no zoom) to the window rect (full zoom), so zooms never reveal padding.

The overlay cursor uses a lighter spring (stiffness 170, damping 24) and shrinks 15 % while pressed; clicks render an "orb" or "ring" for 0.55 s.

## Captions (`project.captions`)

- `items[]`: `{ id, start, end, text, words?: [{ text, start, end }] }` in source time. `words` come from speech-to-text and are dropped when the text is edited by hand.
- `settings`: `show`, `size`, `position`, colors (`fill`, `stroke`, `background`, `activeFill`, `activeStroke`; `null` = none) and `fallbackActive` (captions without word timings use the active style).
- Generation (`src/captions`): system + mic audio is mixed to mono 16 kHz, split into ≤ 28 s pieces at the quietest point, silent pieces are skipped, and each piece is transcribed by Whisper (transformers.js, word timestamps, WebGPU or WASM). Words are grouped into captions on pauses > 0.8 s, sentence ends, 42 characters, 8 words or 5 s.
- The ONNX runtime WASM is bundled with the app (no CDN); model weights are downloaded once from the Hugging Face hub and cached by the browser.
