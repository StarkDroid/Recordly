# Reference screenshots

Pixel references for every Recordly window state, captured from the legacy
Electron/React app before it is retired.

- Source: `E:\Recordly`, branch `feat/local-production`, commit `c42fbb33`
- Captured: 2026-12-03
- Renderer: Vite dev server in `RECORDLY_RENDERER_ONLY=1` mode, Playwright
  Chromium 153, desktop bridge from `tests/ui/bridge.ts`
- Output: `docs/rewrite/reference/screens/`

The rewrite must match these layouts, colors, spacing, typography and motion.
Subpixel font rasterization is expected to differ between machines.

## Index

| File | Window | State | Viewport |
| --- | --- | --- | --- |
| `editor-main.png` | Editor | Loaded recording, Scene tool, dark theme | 1440x1000 |
| `editor-export.png` | Editor | Save-to-device popover: MP4, FHD, 30 FPS | 1440x1000 |
| `editor-annotation.png` | Editor | Text annotation inspector and timeline block | 1440x1000 |
| `editor-home.png` | Editor | Projects dashboard, empty library | 1440x1000 |
| `editor-settings.png` | Editor | Settings dialog, General tab, dark | 1440x1000 |
| `hud-idle.png` | HUD overlay | Idle controls at the bottom center | 1440x900 |
| `hud-recording.png` | HUD overlay | Recording, timer and stop/pause/discard | 1440x900 |
| `hud-microphone.png` | HUD overlay | Audio popover with system audio and devices | 1440x900 |
| `hud-camera.png` | HUD overlay | Webcam popover with a device | 1440x900 |
| `hud-countdown.png` | HUD overlay | Countdown delay popover | 1440x900 |
| `source-selector.png` | Source selector | Screen and window list | 620x640 |
| `countdown.png` | Countdown | Three-second countdown with cancel | 200x200 |
| `update-available.png` | Update toast | Update available | 420x236 |
| `update-downloading.png` | Update toast | Downloading at 42% | 420x236 |
| `update-ready.png` | Update toast | Ready to restart | 420x236 |
| `update-error.png` | Update toast | Update check failed | 420x236 |
| `capture-picker-window.png` | Capture picker | Hovering a window target | 1440x900 |
| `capture-picker-screen.png` | Capture picker | Hovering the whole screen | 1440x900 |
| `capture-picker-area.png` | Capture picker | Drawn area with handles | 1440x900 |
| `onboarding-permissions.png` | Onboarding | macOS permission recovery | 850x850 |
| `onboarding-intro.png` | Onboarding intro | Logo reveal, mid-hold | 1440x900 |
| `permission-accessory-screen.png` | Permission accessory | Screen Recording drag target | 420x320 |
| `permission-accessory-accessibility.png` | Permission accessory | Accessibility drag target | 420x320 |

The onboarding window is macOS-only in practice. It is captured for design
parity because Windows skips the window and reports permissions as allowed.

## Capture caveats

These are renderer captures, not OS window captures:

- Decoration, always-on-top, click-through regions, native capture and real
  permission prompts are owned by the host and are not visible.
- Transparent windows were composited over a neutral desktop gradient so the
  bars and cards are legible. The app itself still paints transparency.
- The editor preview stage can be flat in sub-state captures because the
  headless browser cannot composite the PIXI/WebGL preview the same way the
  packaged app does. Layout, chrome and controls are authoritative; compare
  preview pixels against the packaged app.
- Fonts are the bundled DM Sans and the Playwright Chromium rasterizer. Treat
  glyph edges as non-authoritative.
- Dynamic states that need a real capture or export pipeline are deferred:
  HUD paused and finalizing, floating webcam preview, live export progress,
  and recovery banners.

## Re-capture

The capture spec lives next to this document at
`docs/rewrite/reference/capture/reference-capture.spec.ts`. It imports the
reference test bridge, so it must run from the reference tree.

```powershell
Copy-Item E:\Recordly-rewrite\docs\rewrite\reference\capture\reference-capture.spec.ts `
  E:\Recordly\tests\ui\zz-reference-capture.spec.ts

cd E:\Recordly
npx playwright install chromium
npx playwright test tests/ui/zz-reference-capture.spec.ts --workers=1
```

The spec writes into `E:/Recordly-rewrite/docs/rewrite/reference/screens`. Change
the `OUT` constant to capture somewhere else. Delete
`E:\Recordly\tests\ui\zz-reference-capture.spec.ts` afterwards if the reference
tree must stay clean.

## Adding states

When a new state is captured:

1. Add it to the spec with a deterministic bridge payload.
2. Add a row to the index above.
3. Update the parity inventory if the state maps to a new window or feature.
4. Keep the screenshot dimensions equal to the reference window geometry in
   `parity-inventory.md`.
