# Parity inventory

This inventory is the contract for the rewrite. A feature is only "ported" when
it matches the reference behavior and the visual design, with OS font
rasterization differences tolerated.

Reference build: `E:\Recordly`, branch `feat/local-production`, commit
`c42fbb33`, packaged at `release/win-unpacked/Recordly.exe`.

Status legend: **scaffolded** means the target app has the shell/contract but
not the feature; **pending** means the feature still has to be ported;
**dropped** means the product decision is to remove it.

## Windows

| Window | Query value | Reference geometry and behavior | Status |
| --- | --- | --- | --- |
| Editor | `editor` | Full primary work area, frameless on Windows, min 800×600, background `#000000`, custom controls | Scaffolded |
| HUD overlay | `hud-overlay` | Transparent, always on top, click-through regions, draggable, detached webcam preview | Scaffolded |
| Source selector | `source-selector` | 620×640, min height 420, max 760, centered, transparent, always on top | Scaffolded |
| Countdown | `countdown` | 200×200 centered, transparent, always on top, no taskbar entry | Scaffolded |
| Update toast | `update-toast` | 420×236, top center, transparent, always on top | Scaffolded |
| Capture picker | `capture-picker` | Full display, transparent, region/window selection overlay | Scaffolded |
| Onboarding | `onboarding` | Square, 85% of work-area height, centered, frameless, background `#111214` | Scaffolded |
| Onboarding intro | `onboarding-intro` | Full display, logo reveal, soundtrack handoff | Scaffolded |
| Permission accessory | `permission-accessory` | Small permission callout owned by a parent window | Scaffolded |

## Recording and launch

| Feature | Reference behavior | Status |
| --- | --- | --- |
| Source list | Displays and windows in a list, "Choose recording source" row, no drag region picker | Pending |
| Display capture | Windows Graphics Capture with cursor telemetry | Pending |
| Window capture | Window source selection and tracking | Pending |
| Microphone capture | Device selection, gain, permission state | Pending |
| System audio | WASAPI loopback capture and routing | Pending |
| Webcam | Detached preview, squircle default, size/position/mirror, true circle at 100% radius | Pending |
| HUD controls | Record, pause/resume, stop, timer, drag, click-through, source and webcam toggles | Pending |
| Countdown | Configurable delay, cancel, sound | Pending |
| Cursor | Capture, smoothing, motion blur, click bounce, cursor types | Pending |
| Recording persistence | Streaming file writes, recovery after interrupted recording, thumbnails | Pending |
| Permissions | Windows rows report "Allowed" without fake OS prompts | Pending |
| Tray and global shortcuts | Tray menu, stop from tray, start/stop shortcuts | Pending |
| Update checks | GitHub release check, update toast, download and install | Pending |

## Editor

| Feature | Reference behavior | Status |
| --- | --- | --- |
| Editor shell | Header, preview stage, timeline, inspector, library, command menu | Scaffolded shell only |
| Video playback | Frame-accurate scrubbing, zoom/pan, playback speed | Pending |
| Timeline | Tracks, clips, trim, split, merge, reorder, zoom, snapping | Pending |
| Undo/redo | Editor history with project-aware operations | Pending |
| Auto zoom | Cursor-driven zoom suggestions and manual zoom regions | Pending |
| Annotations | Arrows, shapes, text, blur, drawings, per-annotation timing | Pending |
| Captions | Whisper and Parakeet generation, editing, styling, SRT/VTT export | Pending |
| Audio | Mic/system tracks, gain, mute, fade, clip audio routing | Pending |
| Webcam editing | Size, position, shape, mirror, shadow, border | Pending |
| Backgrounds | Color, gradient, wallpaper, image, blur, padding, shadows | Pending |
| Frame | Aspect ratio, resolution, FPS, crop, rounded corners | Pending |
| Cursor styling | Size, smoothing, motion blur, click effects, cursor theme | Pending |
| Project files | Save, save as, open, autosave, recovery, relink, thumbnails | Pending |
| Library | Recent recordings, previews, delete with protection, reveal in folder | Pending |
| Presets | Motion, caption and background presets | Pending |
| Settings | App, recording, export, shortcuts, language, diagnostics | Pending |
| Keyboard shortcuts | Editor commands, timeline editing, playback, save/export | Pending |
| i18n | 14 locales, including partial Russian coverage | Pending |
| Accessibility | Keyboard navigation, focus-visible treatment, reduced motion | Pending |

## Export

| Feature | Reference behavior | Status |
| --- | --- | --- |
| MP4 (H.264) | WebCodecs/mediabunny path plus native FFmpeg fallback | Pending |
| Native static layout export | Native compositor for static backgrounds and overlays | Pending |
| GIF | Streaming GIF encoder with size estimate and optimization | Pending |
| Audio muxing | Mic/system mix, AAC, clip-aware audio plan | Pending |
| Captions | Burned-in captions and free sidecar export | Pending |
| Progress and cancel | Stage progress, ETA, cancellation, recovery diagnostics | Pending |
| File naming | Suggested names, collision handling, save policy | Pending |
| Export diagnostics | Route selection, runtime info, failure diagnostics | Pending |

## Intentionally dropped

These are product decisions, not missing ports:

- Account creation, sign-in, session storage and cloud sync.
- Billing, plans, upgrades and Stripe checkout.
- Cloud sharing, shared links, upload progress and share tokens.
- Announcements and promotional surfaces.
- Preview/experimental update channel UI.
- Supabase, Cloudflare share worker, email service and hosted viewer.
- Account-gated caption export; caption sidecars are free.

## Reference metrics

Measured from the current tree on 2026-12-03:

| Metric | Reference |
| --- | --- |
| TypeScript files | 1,433 (229,729 lines) |
| TSX files | 285 (48,018 lines) |
| CSS | 43 files (8,136 lines) |
| C++ | 13 files (6,429 lines) plus 12 headers (871 lines) |
| Test files | 474, roughly 5.1k tests |
| Packaged `Recordly.exe` | 227.8 MB |
| `app.asar` | 54.6 MB |
| Unpacked app | 653.7 MB |
| Renderer entry CSS | ~501 KB minified |

These numbers are the reason for the rewrite. They are not targets; they are the
baseline the new app must beat while keeping the same behavior.
