<p align="center">
  <img src="src/assets/camzu-logo.png" width="96" height="96" alt="Camzu logo" />
</p>

<h1 align="center">Camzu</h1>

<p align="center">
  Screen recorder and video editor that runs entirely in your browser.<br />
  No account, no upload, no backend. Your recordings never leave your device.
</p>

<p align="center">
  <strong><a href="https://camzu.figma.site">Live Web Editor</a></strong> ·
  <a href="https://dimas.figma.site/projects/screen-recorder">Case Study</a>
</p>

---

## Features

**Recording (Chrome extension)**

- Record a browser tab or a whole display
- Optional microphone and webcam
- Captures cursor movement and clicks for automatic zoom
- Keyboard shortcut: `Alt+Shift+R` to start or stop

**Editing**

- Automatic zoom that follows clicks, plus manual zoom segments
- Cursor smoothing and click effects
- Timeline with trim, cut, crop, speed, camera, audio, text and blur segments
- Camera layouts and styling
- Backgrounds, padding, rounded corners and shadows
- Captions generated locally with Whisper (WebGPU when available, CPU fallback)
- Microphone noise reduction (RNNoise, WebAssembly)
- Undo and redo
- Light and dark mode

**Export and storage**

- MP4 (WebCodecs), WebM fallback, and GIF
- Projects saved in the browser (IndexedDB)
- Save and open portable project files (`.camzu` format, see [`docs/PROJECT_FORMAT.md`](docs/PROJECT_FORMAT.md))
- Optional sharing to your own Google Drive (see [`docs/google-drive.md`](docs/google-drive.md))

## Getting started

Requirements: Node.js 22 and pnpm 10 (versions are pinned in `.mise.toml`).

```bash
pnpm install
pnpm dev
```

The web editor opens with a demo recording so you can try the editing tools without the extension.

## Chrome extension

Build the extension:

```bash
pnpm build:extension
```

This creates:

- `dist/extension/` — unpacked extension
- `dist/camzu-extension.zip` — zipped build (also copied to `public/camzu-extension.zip`)

Install it in Chrome:

1. Open `chrome://extensions`
2. Turn on **Developer mode**
3. Click **Load unpacked** and select `dist/extension`
4. Pin Camzu, open any website and press **Start recording**

When a recording stops, the editor opens inside the extension.

### Google Drive sharing (optional)

Set a Google OAuth client ID at build time, or paste one in the app's Export panel:

```bash
VITE_GOOGLE_CLIENT_ID=your-client-id.apps.googleusercontent.com
```

The client ID is public; no client secret or server is needed. Setup steps are in [`docs/google-drive.md`](docs/google-drive.md).

## Scripts

| Command                | Description                          |
| ---------------------- | ------------------------------------ |
| `pnpm dev`             | Start the web editor in dev mode     |
| `pnpm build`           | Build the web editor                 |
| `pnpm build:extension` | Build the Chrome extension and zip   |
| `pnpm test`            | Run unit tests (Vitest)              |
| `pnpm typecheck`       | Type-check with TypeScript           |
| `pnpm format`          | Format code with oxfmt               |

## Project structure

```
src/
  model/      Project types, defaults, zustand store with undo/redo, trim/cut time mapping
  zoom/       Auto-zoom generation and cursor path smoothing
  engine/     Canvas renderer shared by preview and export, plus a demo recording
  media/      Playback clock, media loading, audio decode, mix and waveform
  export/     MP4 (WebCodecs + mp4-muxer), WebM fallback, GIF (gifenc worker)
  storage/    IndexedDB and the project file format
  captions/   Caption grouping, speech audio prep, Whisper worker
  cloud/      Google Drive sign-in and upload
  editor/     React UI: top bar, preview, timeline, side rail and panels
extension/    Manifest V3 extension: service worker, offscreen recorder,
              content-script event logger, popup and setup pages
docs/         Project file format and Google Drive setup
```

## Tech stack

React 19, TypeScript, Vite, Tailwind CSS v4, zustand, WebCodecs, mp4-muxer, gifenc, transformers.js (Whisper), RNNoise WASM.

## Privacy

Camzu has no server. Recording, editing, transcription and export all run on your device. Nothing is uploaded unless you choose to share to your own Google Drive.

## Roadmap

- macOS app using the same project format
