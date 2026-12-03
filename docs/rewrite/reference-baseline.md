# Reference baseline

The reference app is the current local-only production build. It stays runnable
while the rewrite is ported.

| Item | Value |
| --- | --- |
| Source | `E:\Recordly` |
| Branch | `feat/local-production` |
| Commit | `c42fbb33` — "Play the logo reveal on every fresh app launch" |
| Packaged app | `release/win-unpacked/Recordly.exe` |
| Captured | 2026-12-03 |

## Runtime stack

| Layer | Reference |
| --- | --- |
| Desktop host | Electron 43 |
| Renderer | React 19.3, TypeScript 5 |
| Bundler | Vite 6 |
| Styling | Tailwind 4, HeroUI 3.2, React Aria |
| Canvas | PixiJS 8, WebGL-first with WebGPU fallback |
| Media | WebCodecs, mediabunny, mp4box, web-demuxer, FFmpeg static |
| Captions | sherpa-onnx, Whisper, Parakeet |
| Input | `uiohook-napi` |
| Native helpers | C++ WGC capture, audio, cursor and GPU export helpers |

## Size

| Artifact | Size |
| --- | --- |
| `Recordly.exe` | 227.8 MB |
| `app.asar` | 54.6 MB |
| Unpacked directory | 653.7 MB |
| Renderer entry CSS | ~501 KB minified |
| Renderer entry JS | Split into editor, HUD, launch, onboarding and toast chunks |

## Source scale

| Kind | Files | Lines |
| --- | --- | --- |
| TypeScript | 1,433 | 229,729 |
| TSX | 285 | 48,018 |
| CSS | 43 | 8,136 |
| C++ | 13 | 6,429 |
| C++ headers | 12 | 871 |
| Tests | 474 | ~5.1k tests |

## Window baseline

| Window | Geometry |
| --- | --- |
| Editor | Full primary work area, min 800×600 |
| HUD | Content-sized, transparent, always on top |
| Source selector | 620×640, min height 420, max 760 |
| Countdown | 200×200 |
| Update toast | 420×236 |
| Onboarding | Square, 85% of work-area height |
| Capture picker | Full display |

## Behavior baseline

- Recording sources are chosen from a list, not a drag region picker.
- Webcam defaults to a rounded square; the corner-radius slider reaches a true
  circle at 100%.
- The webcam is detached from the HUD and independently draggable.
- The logo reveal plays on every fresh launch.
- Account, billing, cloud share and announcements are absent.
- Caption sidecar export is free.
- Update checks use GitHub releases.
- Windows permission rows report "Allowed".

## Known reference test issues

These are unrelated to the rewrite and should not be copied:

- `electron/mediaServer.test.ts` and
  `electron/ipc/recording/windowsStopRecovery.test.ts` can time out under
  parallel runs.
- `electron/ipc/project/manager.test.ts` expects `ENOTDIR`, but Windows returns
  `ENOENT`.

## Baseline measurements to reproduce on the rewrite

The rewrite must measure the same scenarios before claiming a performance win:

1. Cold start from process launch to a visible, interactive editor window.
2. Idle working set after 60 seconds with the editor open.
3. Recording working set with display capture, microphone and system audio.
4. Time to first preview frame after opening a 30-second 1080p recording.
5. Export wall time for a 30-second 1080p/30 MP4 with captions.
6. Installer size and installed size.

Budgets are set in `apps/desktop/scripts/check-budgets.mjs` once the first
release build exists. Until then the reference numbers above are the comparison
points.
