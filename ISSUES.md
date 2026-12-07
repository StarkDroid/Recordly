# Recordly rewrite — issues and roadmap

This is the user-facing intake list. Drop new feature requests and detected
issues under **Open**. Resolved items get struck through and moved to
**Resolved** with the commit that fixed them.

The detailed engineering checklist stays in
[`docs/rewrite/todos.md`](docs/rewrite/todos.md). This file is the short,
shared view of what is open and where the rewrite is going.

## Open — bugs

<!-- Add new bugs here. One checkbox per item, with the screen or action. -->

- [ ] Release builds only bundle ffmpeg when `npm run prepare:media` finds it on
      `PATH`; CI images should provision it.

## Open — features

<!-- Add new feature requests here. One checkbox per item. -->

- [ ] Interruption recovery for recordings that end unexpectedly.
- [ ] Webcam capture is implemented but still needs validation on real hardware.
- [ ] Editor timeline: merge, reorder and multi-track clips (zoom, pan, trim,
      split and snapping are in).
- [ ] Animated zoom easing and auto-zoom heuristics beyond click clustering.
- [ ] Live update payloads for the update-toast window.
- [ ] Editor parity: frame borders, generated captions, multi-track audio and
      project relinking.
- [ ] Export parity: a CI-provisioned ffmpeg bundle; MP4/GIF, burned captions,
      every annotation kind, progress, cancel and diagnostics are in.
- [ ] macOS and Linux ports after Windows parity.
- [ ] App signing and notarization once the port is complete.

## Resolved

- [x] ~~Image, arrow and blur annotations were preview-only.~~
      Fixed in `e39d8f04`.
- [x] ~~Orphaned library sidecars had no cleanup path.~~ Fixed in `931f87b7`.
- [x] ~~The camera preview could not be moved independently of the recording bar.~~
      Fixed in `df756ef0` (live preview landed in `3805132c`).
- [x] ~~Webcam mask shapes and roundness were missing.~~ Ported from the
      original app in `df756ef0`.
- [x] ~~Capture, caption and motion settings were visual only.~~ Fixed in
      `63ec4c7f`.
- [x] ~~No focus-visible or reduced-motion treatment.~~ Foundations landed in
      `931f87b7`; the full accessibility audit is still open.
- [x] ~~Video scene wallpapers were not implemented.~~ Fixed in `e39d8f04`.
- [x] ~~Microphone audio level meters were missing from the HUD.~~
      Fixed in `e39d8f04`.
- [x] ~~Library folders.~~ Fixed in `e39d8f04` (earlier folder work in
      `d48936ae`).
- [x] ~~Reference appearance previews, fonts, wallpapers, cursors and the
      onboarding demo were not bundled.~~ Fixed in `e39d8f04`.
- [x] ~~Settings toggles were visual only.~~ Fixed in `e39d8f04`.
- [x] ~~Reference glass-shader logo reveal instead of the simple fade.~~
      Fixed in `c1d02043`.
- [x] ~~Colored DWM border/corner pixels outside the source-selector radius.~~
      Fixed in `c1d02043`.
- [x] ~~Microphone and camera names were missing from the HUD popovers.~~
      Fixed in `c1d02043`.
- [x] ~~Cancelling the countdown still started recording.~~
      Fixed in `c1d02043`.
- [x] ~~Display and window recording to H.264 MP4.~~
      Landed in `47a18a9c`.
- [x] ~~Reference recording quality: 60 fps and 20 Mbps.~~
      Fixed in `0fe5fb0a`.
- [x] ~~System audio and microphone recording with WASAPI, muxed as AAC
      192 kbps.~~ Landed in the audio pipeline commit.
- [x] ~~Remove the empty AAC track when audio is disabled.~~ Landed with the
      audio pipeline.
- [x] ~~Colored sharp edges on the source-selector top corners when unfocused.~~
- [x] ~~The source selector stayed open after the HUD was hidden.~~
- [x] ~~Cursor telemetry sidecar.~~
- [x] ~~Recording finalizing, discard and error states in the HUD.~~
- [x] ~~Recording thumbnails.~~
- [x] ~~Project library with thumbnails, open/delete/reveal.~~
- [x] ~~Single-recording playback and scrubbing shell.~~
- [x] ~~HUD bar drag inside the full-screen overlay.~~
- [x] ~~Microphone device selection by captured device name.~~
- [x] ~~Editor scene panel with colour/gradient wallpapers, padding, blur,
      shadow, radius and remove-background.~~ Landed in the reference editor
      rebuild.
- [x] ~~Timeline zoom, pan, trim, split and ruler.~~
- [x] ~~Undo and redo.~~
- [x] ~~Manual zoom regions and auto zoom from cursor clicks.~~
- [x] ~~Annotation text, arrow and blur tools with preview styling.~~
- [x] ~~Caption editing plus SRT and VTT sidecar export.~~
- [x] ~~Cursor styling in the preview and burned into MP4 exports.~~
- [x] ~~Audio volume, mute, fade-in and fade-out in preview and exports.~~
- [x] ~~Export progress and cancel with ffmpeg progress parsing.~~
- [x] ~~Native MP4 import into the project library with thumbnails.~~
- [x] ~~Image wallpapers, aspect-ratio presets and crop controls.~~
- [x] ~~Save-to-device dialog with format-aware file names.~~
- [x] ~~Project autosave with a `.bak` recovery sidecar.~~
- [x] ~~Synthesised intro soundtrack during the logo reveal.~~
- [x] ~~Bundle ffmpeg/ffprobe in packaged builds and resolve them next to the
      executable or in `resources/`.~~
- [x] ~~Webcam capture from the HUD, floating preview, editor PiP controls and
      MP4 export overlay.~~
- [x] ~~Source selector thumbnails and window list.~~
      Landed in `bee6ef18`.
- [x] ~~Phase 0 foundation and Phase 1 window manager, HUD, tray and launch
      surfaces.~~ Landed in `93cc00bd`.

## Roadmap

Current phase: **Phase 3 — editor parity**.

### Phase 0 — foundation

- [x] Fork, branch and worktree
- [x] Tauri 2 + Svelte 5 scaffold
- [x] Design tokens and DM Sans
- [x] `recordly-core` contracts
- [x] MSVC release build and NSIS installer
- [x] CI, bundle budget, startup and memory baselines
- [x] Reference screenshots for every window state

### Phase 1 — windows, onboarding, permissions, tray

- [x] Window manager for all nine surfaces
- [x] Editor geometry and custom controls
- [x] HUD overlay with click-through regions and popovers
- [x] Source selector, countdown, update-toast shell and capture picker
- [x] Onboarding, glass logo reveal and permission accessory
- [x] Tray menu, stop-from-tray and single-instance behavior
- [x] HUD bar drag
- [ ] HUD capture-protection toggle
- [ ] Accessibility smoke test

### Phase 2 — recording pipeline

- [x] Display and window source discovery with thumbnails
- [x] Windows Graphics Capture to H.264 MP4
- [x] Reference quality: source resolution, 60 fps, 20 Mbps
- [x] Pause, stop, tray state and HUD capture exclusion
- [x] Countdown cancellation and stable source ids
- [x] WASAPI system audio loopback
- [x] WASAPI microphone capture and mixing
- [x] Cursor telemetry
- [x] Thumbnails, finalizing and error UI
- [x] Microphone device selection
- [x] Microphone level meters
- [x] Webcam capture and floating preview
- [ ] Interruption recovery

### Phase 3 - editor parity

- [x] Editor shell and preview stage
- [x] Single-recording playback and scrubbing
- [x] Project library with thumbnails, open, delete, reveal and import
- [x] Timeline zoom and pan
- [x] Timeline trim and split
- [ ] Timeline merge, reorder and multi-track clips (snapping is in)
- [x] Undo and redo
- [x] Auto zoom and manual zoom regions
- [x] Text, arrow and blur annotations
- [x] Image annotations and exporting every annotation kind
- [x] Captions and SRT/VTT export
- [ ] Generated captions
- [x] Audio volume, mute and fades
- [ ] Multi-track audio
- [x] Webcam editing
- [x] Colour and gradient backgrounds
- [x] Image wallpapers
- [x] Video wallpapers
- [x] Frame aspect ratio and crop
- [x] Cursor styling
- [x] Save, autosave and `.bak` recovery
- [ ] Project relink and save-as
- [x] Library search, filters, sorting and import
- [x] Library cleanup of orphaned sidecars
- [x] Settings and shortcuts
- [ ] 14 locales
- [ ] Accessibility

### Phase 4 — export

- [x] MP4 H.264 export
- [x] Native static-layout compositor
- [x] Colour/gradient scene compositing with padding and rounded corners
- [x] GIF export
- [x] Audio muxing, volume and fades
- [x] Burned-in captions and free sidecar export
- [x] Cursor burn-in from telemetry
- [x] Zoom-region compositing
- [x] Progress and cancel
- [x] Export diagnostics from ffmpeg stderr
- [x] Save dialog and file naming

### Phase 5 — packaging and release

- [ ] Update feed and signature verification
- [ ] Windows signing: SignPath Foundation or Certum Open Source
- [ ] macOS notarization decision
- [ ] Release notes, checksums and upgrade path
- [ ] Remove the legacy Electron/React tree after parity

## How to add an item

1. Put it under **Open — bugs** or **Open — features**.
2. Use one `- [ ]` checkbox per item, with the screen or action involved.
3. When it is fixed, the agent strikes it through and moves it to **Resolved**
   with the commit id.
