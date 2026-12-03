# Recordly rewrite — issues and roadmap

This is the user-facing intake list. Drop new feature requests and detected
issues under **Open**. Resolved items get struck through and moved to
**Resolved** with the commit that fixed them.

The detailed engineering checklist stays in
[`docs/rewrite/todos.md`](docs/rewrite/todos.md). This file is the short,
shared view of what is open and where the rewrite is going.

## Open — bugs

<!-- Add new bugs here. One checkbox per item, with the screen or action. -->

- [ ] HUD bar drag inside the full-screen overlay is not implemented.
- [ ] Packaged builds do not bundle ffmpeg yet; audio muxing expects it on
      `PATH` or `RECORDLY_FFMPEG_PATH`.
- [ ] The intro soundtrack is not ported.

## Open — features

<!-- Add new feature requests here. One checkbox per item. -->

- [ ] Interruption recovery for recordings that end unexpectedly.
- [ ] Microphone device selection and audio level controls.
- [ ] Webcam recording and the detached floating preview.
- [ ] Editor timeline: zoom, pan, tracks, trim, split, merge, reorder and
      snapping.
- [ ] Live update payloads for the update-toast window.
- [ ] Editor parity: playback, timeline, annotations, captions, backgrounds,
      frames, projects, library, settings and shortcuts.
- [ ] Export parity: MP4/GIF, captions, progress, cancel and diagnostics.
- [ ] macOS and Linux ports after Windows parity.
- [ ] App signing and notarization once the port is complete.

## Resolved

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
- [ ] HUD bar drag and capture-protection toggle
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
- [ ] Microphone device selection and audio levels
- [ ] Webcam capture and floating preview
- [ ] Interruption recovery

### Phase 3 - editor parity

- [x] Editor shell and preview stage
- [x] Single-recording playback and scrubbing
- [x] Project library with thumbnails, open, delete and reveal
- [ ] Timeline zoom and pan
- [ ] Timeline tracks, trim, split, merge, reorder and snapping
- [ ] Undo and redo
- [ ] Auto zoom and manual zoom regions
- [ ] Annotations
- [ ] Captions and SRT/VTT export
- [ ] Audio tracks and fades
- [ ] Webcam editing
- [ ] Backgrounds and frames
- [ ] Cursor styling
- [ ] Projects, autosave, recovery and relink
- [ ] Library
- [ ] Settings and shortcuts
- [ ] 14 locales
- [ ] Accessibility

### Phase 4 — export

- [ ] MP4 H.264 export
- [ ] Native static-layout compositor
- [ ] GIF export
- [ ] Audio muxing
- [ ] Burned-in captions and free sidecar export
- [ ] Progress, ETA, cancel and diagnostics
- [ ] File naming and save policy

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
