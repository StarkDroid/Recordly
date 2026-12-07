# Rewrite todos

Living checklist for the Tauri/Svelte rewrite. Update this file as work lands and
keep [README.md](README.md) in sync with the current state.

Status keys: **done**, **doing**, **next**, **later**, **blocked**.

## Product decisions

- [x] **done** Rewrite without Electron or React.
- [x] **done** Target Tauri 2 + Svelte 5 + Rust media core.
- [x] **done** Ship Windows first; macOS and Linux after Windows parity.
- [x] **done** Match the existing layout, colors, motion and effects; tolerate
      OS font rasterization differences.
- [x] **done** Drop accounts, billing, cloud sharing, announcements and the
      preview update channel.
- [x] **done** Keep caption sidecar export free.
- [x] **later** Revisit macOS and Linux after Windows parity.
- [x] **later** App signing and notarization after the full port, not now.

## Repository and branch

- [x] **done** Fork to `StarkDroid/Recordly`, remote `fork`.
- [x] **done** Branch `rewrite/tauri` from `feat/local-production`.
- [x] **done** Worktree at `E:\Recordly-rewrite` with the rewrite in
      `apps/desktop`.
- [x] **done** Keep the legacy app runnable in `E:\Recordly` as the parity
      reference.
- [x] **done** Push every rewrite commit to `fork/rewrite/tauri`.
- [x] **later** Merge `rewrite/tauri` into `main` only when the port is done.

## Phase 0 — foundation

- [x] **done** Tauri 2 host, frameless window, custom window controls.
- [x] **done** Svelte 5 renderer with Vite 8, TypeScript and Tailwind 4.
- [x] **done** Reference dark tokens and DM Sans.
- [x] **done** `windowType` query convention for every reference surface.
- [x] **done** `recordly-core` contracts for capture, audio, cursor, export and
      timeline with unit tests.
- [x] **done** Typed renderer bridge and `core_info` IPC.
- [x] **done** MSVC toolchain and release NSIS installer.
- [x] **done** CI workflow for renderer, Rust and visual regression.
- [x] **done** Bundle budget and startup/memory measurement scripts.
- [x] **done** Performance baseline recorded.
- [x] **done** Reference screenshots for every window state.
- [ ] **next** Recorded reference clips for editor and export comparisons.
- [ ] **later** Accessibility smoke test and audit.

## Phase 1 - windows, onboarding, permissions, tray

- [x] **done** Window manager: create, show, position and close every window type
      with reference geometry and transparency.
- [x] **done** Editor window geometry and custom controls on Windows.
- [x] **done** HUD overlay: transparent, always on top, click-through regions,
      show/hide, and hidden while a desktop surface is open.
- [ ] **next** HUD bar drag, capture protection and recording-state transitions
      owned by the capture pipeline.
- [x] **done** Source selector window and list-based source picker for displays.
      Window targets arrive with the capture backend.
- [x] **done** Countdown window.
- [x] **done** Update toast window shell. Live update payloads land with the
      update feed.
- [x] **done** Capture picker window with whole-screen and drag-area selection.
      Window target hit-testing arrives with the capture backend.
- [x] **done** Onboarding window and Windows permission reporting.
- [x] **done** Onboarding intro logo reveal on every fresh launch.
- [x] **done** Permission accessory window.
- [x] **done** Tray icon, tray menu and stop-from-tray event.
- [ ] **later** Global shortcuts. The reference only registers contextual zoom
      and drawing shortcuts, so they move with those features.
- [x] **done** Single-instance behavior and app lifecycle.

## Phase 2 - recording pipeline

- [x] **done** Enumerate displays and top-level windows with thumbnails for the
      source selector.
- [x] **done** Windows Graphics Capture for displays and windows with H.264 MP4
      output, pause, stop, HUD capture exclusion and tray state.
- [x] **done** WASAPI microphone capture and system-audio loopback, mixed and
      muxed as AAC 192 kbps.
- [x] **done** Cursor telemetry sidecar with normalized positions and buttons.
- [x] **done** Recording thumbnail and HUD finalizing/error states.
- [x] **done** Editor project library with open, delete and reveal.
- [x] **done** Single-recording playback, scrubbing and timeline shell.
- [x] **done** Microphone device selection using native WASAPI device names.
- [x] **done** Microphone audio level meters in the HUD, driven by the capture
      peak level.
- [ ] **next** Interruption recovery and recorder edge cases.
- [x] **done** Webcam capture, floating preview and editor PiP.
- [ ] **next** Streaming recording writes and recovery.
- [ ] **next** Source switching and countdown/cancel semantics beyond the first
      pass.
- [ ] **next** Recording permissions and error recovery on Windows.

## Phase 3 - editor parity

- [x] **done** Editor shell: header, preview stage, timeline, inspector, library.
- [x] **done** Single-recording playback and scrubbing.
- [x] **done** Timeline zoom and pan.
- [x] **done** Trim, split and a single clip track.
- [x] **done** Trim snapping to the playhead, splits, annotations, captions and
      zoom regions.
- [ ] **next** Merge, reorder and multi-track clips.
- [x] **done** Undo and redo.
- [x] **done** Auto zoom from cursor clicks and manual zoom regions.
- [x] **done** Text, arrow, blur and image annotations in the preview and
      timeline.
- [x] **done** Export text, image, arrow and blur annotations.
- [x] **done** Caption editing, styling and SRT/VTT export.\n- [ ] **next** Caption generation.
- [x] **done** Audio volume, mute and fades.\n- [ ] **next** Multi-track audio.
- [x] **done** Webcam size, position, mirror, mask shape (squircle, circle,
      rectangle), roundness and export overlay.
- [x] **done** Independent camera preview drag in the HUD and the editor.
- [x] **done** Colour and gradient backgrounds, blur, padding, shadow and radius.
- [x] **done** Image wallpapers from the bundled reference library.
- [x] **done** Video wallpapers in the preview and the export.
- [x] **done** Aspect ratio presets and crop controls.
- [x] **done** Cursor styling in the preview and in exported MP4s.
- [x] **done** Save, autosave and `.bak` recovery.\n- [ ] **next** Save as and relink.
- [x] **done** Library search, filters, sorting, import, delete and reveal.
- [x] **done** Library folders: create, delete, assign and filter projects.
- [x] **done** Library cleanup of orphaned sidecars, with a health summary in
      Settings.
- [ ] **next** Presets for motion, captions and backgrounds.
- [x] **done** Settings and shortcut reference UI.
- [x] **done** Shared typed settings store wired across the editor and HUD,
      including theme, devices, quality and motion.
- [x] **done** Reference assets bundled: DM Sans and TikTok Sans, appearance
      previews, wallpapers, cursors, aspect-ratio icons and the onboarding
      demo video.
- [x] **done** Keyboard shortcuts.
- [ ] **next** 14 locales and i18n plumbing.
- [ ] **next** Accessibility: keyboard navigation, focus and reduced motion.

## Phase 4 — export

- [x] **done** MP4 H.264 export.
- [x] **done** Static scene compositor with padding and rounded corners.
- [x] **done** GIF export.
- [x] **done** Audio muxing with volume and fades.
- [x] **done** Burned-in captions and SRT/VTT sidecar export.\n- [x] **done** Cursor burn-in from telemetry.
- [x] **done** Export progress and cancel.
- [x] **done** Save dialog and format-aware file naming.
- [x] **done** Export diagnostics from ffmpeg stderr.

## Phase 5 — packaging and release

- [ ] **next** Update feed and signature verification.
- [ ] **later** Code signing: SignPath Foundation and Certum Open Source for
      Windows.
- [ ] **later** macOS notarization decision (requires Apple Developer Program).
- [ ] **later** Release notes, checksums and upgrade path from the Electron app.
- [ ] **later** Delete the legacy Electron/React tree once parity is verified.

## Open questions

- [ ] **later** Which updater feed signs the rewrite builds.
- [ ] **later** Whether to keep the legacy project format or migrate it.
- [ ] **later** Whether Windows 10 remains supported after the rewrite.
