# Recordly rewrite

Recordly is being rebuilt as a Tauri 2 desktop app with a Svelte 5 renderer and a
Rust media core. The Electron main process and the React renderer are reference
implementations only; they are not part of the target architecture.

## Status

Phase 1 is the window and presence phase. It ports every window type, the
onboarding and permission surfaces, the tray and single-instance behavior. The
recording, editing and export pipelines are still Phase 2 to Phase 4 work.

| Area | State |
| --- | --- |
| Tauri 2 shell | Scaffolded and launching on Windows |
| Svelte 5 renderer | Scaffolded with Vite 8, TypeScript and Tailwind 4 |
| Design tokens | Extracted from the current packaged dark theme |
| Rust media core | Contract crate with capture, audio, cursor, export and timeline types |
| Window manager | Editor, HUD, source picker, countdown, update toast, capture picker, onboarding, intro and permission accessory |
| Onboarding and permissions | Windows reports permissions as allowed and skips the prompt |
| Tray and lifecycle | Tray menu, stop-from-tray event and single-instance focus |
| Recording pipeline | Windows Graphics Capture to H.264 MP4 for displays and windows |
| Audio and cursor | WASAPI system/microphone capture, device selection and cursor telemetry |
| Editor | Project library, scene styling, timeline, annotations, captions, cursor, zoom and crop |
| Export | MP4/GIF with scene, cursor, text, captions, zoom, crop, audio and progress |
| Windows media backends | WASAPI audio, cursor telemetry and webcam capture |
| Legacy Electron/React app | Kept runnable as the parity reference |
| CI and visual regression | Running with screenshot and bundle budgets |
| Reference screenshots | Captured for every window state |

Phase 0 is complete except for recorded reference clips. Phase 1 is complete
except for the capture-protection toggle and live update payloads. Phase 2 has
display/window recording, WASAPI audio, native microphone selection and level
metering, cursor telemetry, thumbnails, webcam capture and the finalizing UI;
interruption recovery remains. Phase 3 has the editor shell, library and
folders, scene/frame styling with the bundled image and video wallpapers,
timeline editing with snapping, annotations with full export, captions, cursor
styling, zoom, crop, shared settings, autosave, library cleanup and export;
generated captions, multi-track audio, timeline merge/reorder, presets,
relinking, 14 locales and a full accessibility pass remain. Phase 4 has MP4/GIF
export with progress, cancel and diagnostics; ffmpeg/ffprobe bundle from
`resources/` when provisioned before a release build.

## Progress log

### 2026-12-08

- Bundled the reference fonts, appearance previews, wallpaper library, cursor
  set, aspect-ratio artwork and onboarding demo.
- Added one typed settings store shared by the editor and HUD, with light,
  dark and system themes, device selection, quality and motion controls.
- Microphone selection now uses native WASAPI names, with a live level meter
  driven by the capture thread.
- Export now composites image, arrow and blur annotations; video wallpapers
  work in the preview and the export.
- Aspect-ratio presets expanded; trim handles snap to timeline landmarks.
- Library folders and orphaned-sidecar cleanup, plus focus-visible and
  reduced-motion foundations.
- Webcam mask shapes (squircle, circle, rectangle), roundness, position
  presets and an independently draggable camera preview in the HUD and editor.
- Capture, caption and motion preferences now drive the recorder and preview
  instead of only being stored.

### 2026-12-03

- Phase 0 scaffolded: Tauri 2 host, Svelte 5 renderer, design tokens, brand
  assets and `recordly-core` contracts.
- MSVC toolchain installed; release build and NSIS installer verified.
- Quality gates added: CI workflow, Playwright visual test, bundle budget and
  startup/memory measurement.
- Release baseline captured: 4.46 MB binary, 1.59 MB installer, ~90 ms warm
  startup and ~182 MB idle private memory.
- Reference screenshots captured for every window state, plus editor main,
  export, annotation, home and settings surfaces.
- Phase 1 window manager: all nine window types with reference geometry,
  frameless chrome, transparency and per-monitor capture pickers.
- HUD overlay: click-through cursor watcher, interactive-region reporting,
  idle/recording/paused controls and mic, camera and countdown popovers.
- Source selector, countdown, update toast, capture picker, onboarding, logo
  reveal, permission accessory, tray menu and single-instance behavior.
- Display and window source discovery with live thumbnails for the selector.
- Reference glass-shader logo reveal with the original spring timing.
- Microphone and camera labels unlock through a temporary media probe, matching
  the reference selectors.
- Countdown cancellation now stops the pending recording start.
- Windows Graphics Capture recording: H.264 MP4 for displays and windows,
  60 fps, 20 Mbps, pause/stop, HUD capture exclusion and real tray recording
  state.
- WASAPI system audio and microphone capture, mixed and muxed as AAC 192 kbps.
- Cursor telemetry sidecars, recording thumbnails, and the HUD finalizing and
  error states.
- Project library with recorded thumbnails, open/delete/reveal actions and a
  single-recording playback shell with scrubbing.
- Source selection now carries stable source ids into the recorder.
- HUD is hidden while the editor or a full-screen surface is open so the
  Windows layered-window compositor never paints a black overlay.
- Signing deliberately deferred until the port is complete.


## Layout

```
apps/desktop/                 Tauri + Svelte app
  src/                        Svelte renderer
  src-tauri/                  Tauri host (Rust)
    crates/recordly-core/     Platform-neutral media contracts
src/                          Legacy React renderer (reference)
electron/                     Legacy Electron host (reference)
services/                     Legacy cloud services (removed from the product)
docs/rewrite/                 Rewrite architecture, parity and signing docs
```

## Prerequisites

- Windows 11 with WebView2 Runtime
- Node.js 22 or newer
- Rust stable with the MSVC toolchain
- Visual Studio 2022 Build Tools with **Desktop development with C++**
- Git

The MSVC toolchain is installed and the release build is verified. The GNU Rust
toolchain can still build the shell as a development fallback, but its linker
emits a manifest-merge warning; release artifacts must be produced with MSVC.

## Run

```powershell
cd apps/desktop
npm install
npm run tauri:dev
```

Renderer-only development:

```powershell
cd apps/desktop
npm run dev
```

Build the renderer and the desktop bundle:

```powershell
cd apps/desktop
npm run check
npm run build
npm run tauri:build
```

## Guardrails

- No Electron and no React in `apps/desktop`.
- The renderer never calls a platform API directly; all native work goes
  through a typed Tauri command or event.
- The design language comes from the tokens in `docs/rewrite/design-tokens.json`
  and `apps/desktop/src/app.css`.
- Cloud accounts, billing, shared links and announcements are intentionally
  removed. They are not parity targets.
- The legacy app stays runnable until the rewrite reaches parity; do not delete
  reference code before its replacement is verified.

## Documents

- [Issues and roadmap](../ISSUES.md)
- [Todos](todos.md)
- [Parity inventory](parity-inventory.md)
- [Architecture](architecture.md)
- [Design tokens](design-tokens.json)
- [Phase 0](phase-0.md)
- [Phase 1](phase-1.md)
- [Phase 2](phase-2.md)
- [Phase 3](phase-3.md)
- [Reference baseline](reference-baseline.md)
- [Reference screenshots](reference/README.md)
- [Performance](performance.md)
- [Code signing](signing.md)
