# Changelog

Every release collects the merged pull requests not covered by an earlier release tag, with entries grouped from their titles and descriptions.

## v2.2.0 - 2027-01-02

### Features

#### Integrate safe upstream PRs (2026-12-31) ([#7](https://github.com/StarkDroid/Recordly/pull/7)) by @StarkDroid

Integrates the open upstream PRs that are safe alongside the fork customizations, and refreshes previously integrated PRs whose upstream heads received follow-up fixes. Upstream PR numbers refer to webadderallorg/Recordly.

##### Integrated (new)
- **#1505** Keep the saved camera and microphone working after a restart: resolve stale per-origin device IDs by label and fall back to the default camera instead of failing startup.
- **#1507** Reserve undo/redo shortcuts and pause editor shortcuts while recording a key binding.
- **#1523** Allow capitalization-only project renames on Windows while keeping backups, checkpoints and thumbnails.
- **#1524** Restore the project name and rename control after a refused library rename.
- **#1525** Pass clicks outside the idle HUD through on X11, including short-screen clipping after menu close.
- **#1529** Reuse `Intl.NumberFormat` in timeline blocks to reduce per-frame allocations during playback.

##### Refreshed (previously integrated)
- **#1394** Match current frame in custom gradients: adds stale-frame rejection and restores the `FrameSampleContext.Provider` that was lost in an earlier sync conflict resolution (the button had stopped rendering).
- **#1387** Filler word and long-silence removal: latest timing/audio-alignment fixes, language selection and pause threshold.
- **#1392** Discard and record again: latest safety/serialization fixes, plus restored editor header trigger/dialog wiring lost in the sync resolution.

##### Reviewed and skipped
- #1504 (portrait mouse follow duplicates the fork's vertical pointer-locked framing).
- #1510 (audio timing/export overlap), #1512 (conflicts with the current HUD popover API), #1513/#1514/#1515/#1516/#1517/#1518/#1520 (large upstream integration PRs touching fork-customized launch, annotation, timeline, recording or export paths), #1530 (stacked on #1515).
- Updated heads of already-integrated #1391/#1421/#1422/#1423 conflict heavily with the fork's rewritten annotation, idle-cut, loudness and multi-ratio code; left for targeted refresh later.
- Draft PRs #1448/#1456/#1501 skipped.

##### Docs
- AGENTS.md records the 2026-12-31 upstream sync, PR triage, drawing annotation architecture, restored sync-regression checks and the known Windows Vitest baseline (69 failures in 11 platform-environment suites).

##### Verification
- `npm run typecheck` clean
- `npm run lint` clean (only 2 pre-existing hook-deps warnings)
- Full `npm test`: same 11 platform-environment failing suites / 69 tests as the fork baseline; no new failures; 581 files passed
- Targeted tests for every integrated PR and refreshed feature passed

#### Show captured audio waveforms on the timeline ([#9](https://github.com/StarkDroid/Recordly/pull/9)) by @StarkDroid

##### Summary

Adds a dedicated captured-audio view to the editor timeline, showing the waveform of the recorded audio (microphone, system audio, or embedded source audio) underneath the video clip track.

##### Changes

- Show the existing source-audio waveform rows automatically whenever clips and captured audio peaks are available, instead of hiding them behind the removed per-clip separation setting.
- Render the captured waveform for every clip, following cuts, trims, moves and clip speed through the existing source-span mapping.
- Keep the waveform rows synced with timeline height/track counting and show the source-audio volume control whenever a clip with captured audio is selected.
- Add a Playwright regression test that mocks a captured microphone sidecar and verifies the new track draws a waveform canvas.

##### Verification

- `npm run typecheck` clean
- `npm run lint` clean (2 pre-existing hook dependency warnings)
- Timeline/audio Vitest suites: 29 files / 348 tests passed
- New UI test `tests/ui/captured-audio-timeline.spec.ts` passed

#### Add device frame orientation control with ratio-aware default ([#11](https://github.com/StarkDroid/Recordly/pull/11)) by @StarkDroid

##### Summary
- Add an orientation selector (Auto, Portrait, Landscape) to the device frame settings.
- Device frame orientation now defaults to the chosen frame ratio: portrait ratios use portrait hardware, otherwise landscape.
- Carry the orientation through preview, modern/legacy video export, GIF export, project thumbnails, saved projects, and editor presets/preferences.
- Keep a manual Portrait/Landscape override independent of the selected aspect ratio.
- Keep device frames fully visible across aspect ratios: render the frame and backdrop outside the camera transform, contain-fit the frame, and disable vertical cover-follow while a frame is active.
- Hide **Check for Updates** in the tray/taskbar popup in local mode, matching the application Help menu.
- Show the current app version centered at the bottom of the Home sidebar.

##### Test plan
- [x] `npm run typecheck`
- [x] `npx vitest run src/components/video-editor src/lib/exporter` (2919 tests)
- [x] `npx vitest run src/components/video-editor/deviceFrame.test.ts` (2925 tests) and `tests/ui/device-frame-orientation.spec.ts`
- [x] `npx vitest run src/components/video-editor/dashboard/AppVersionLabel.test.tsx`
- [x] `npx playwright test tests/ui/device-frame-orientation.spec.ts --workers=1`
- [x] `npm run lint`

### Fixes

#### Keep recorded webcam synced with timeline cuts ([#8](https://github.com/StarkDroid/Recordly/pull/8)) by @StarkDroid

##### Root cause

Windows native capture names the screen file with the main-process start timestamp, while the webcam writer names its file with the renderer's start timestamp. Paired recordings therefore differ by a few milliseconds, for example:

- `recording-1798816346909.mp4`
- `recording-1798816346891-webcam.mp4`

shouldLoopWebcamSource only recognized matching stems or the exact `recording-<video timestamp>-webcam` filename, so these recorded webcams were misclassified as standalone uploads and saved with loop: true.

With loop: true, webcam sync follows timeline time instead of the screen source time (webcamReferenceSeconds). Cutting out a middle segment makes screen video and mic audio jump forward in source time, while the webcam keeps playing on the uncut timeline clock — producing the drift where the webcam appears not to receive the cuts.

##### Fix

- Recognize separately timestamped `recording-<digits>` / `recording-<digits>-webcam` files in the same recordings folder as a paired recording when their start timestamps are within the startup skew window.
- Recompute webcam pairing when loading saved projects so projects already saved with the incorrect loop: true are repaired in memory and follow cuts again; the corrected flag persists on the next save.
- Added regression tests covering the observed paired filenames, old saved projects, and non-paired uploads.

##### Verification

- `npm run typecheck` clean
- `npm run lint` clean (2 pre-existing hook dependency warnings)
- Targeted suite: 18 files / 258 tests passed, including webcam sync, project load, clip playback and modern/legacy webcam export tests

#### Remove webcam width control from the recording HUD ([#12](https://github.com/StarkDroid/Recordly/pull/12)) by @StarkDroid

Remove the webcam width slider from the recording HUD camera picker, keep rounding in the HUD and width controls in the editor.

#### Eliminate double zoom-out, detect stale MCP setups, and restore preview quality ([#10](https://github.com/StarkDroid/Recordly/pull/10)) by @StarkDroid

##### Summary
- Fix the double zoom-out after an isolated zoom region: pointer follow now starts from the displayed zoom scale instead of replaying the spring from the old zoom depth.
- Detect Recordly-managed MCP client entries left by another profile/installation, mark them as needing repair, and allow **Repair setup** to replace the stale entry instead of conflicting.
- Restore visible production preview quality controls: a **Quality** menu (Auto with effective scale, Full, 1/2, 1/4) and the **Proxy** quality menu beside Crop.

##### Test plan
- [x] `npm run typecheck`
- [x] `npx vitest run electron/agentConnections.test.ts src/components/video-editor/videoPlayback/cameraPan.test.ts src/components/video-editor/hooks/usePlaybackResolution.test.ts src/i18n tests`
- [x] `npx playwright test tests/ui/preview-quality.spec.ts --workers=1`
- [x] `npm test` (Windows baseline only: 69 failures in 11 known platform-environment suites)
- [x] Rendered the open project via the CLI renderer and verified a single smooth zoom-out around 68.6–72.0 s.
- [x] `npm run build:win` and installed `release/Recordly-windows-x64.exe`.

## v2.1.0 - 2026-12-25

### Features

#### Vertical recording view and fork integrations ([#1](https://github.com/StarkDroid/Recordly/pull/1)) by @StarkDroid

Our changes on top of the upstream sync (#2, now merged into `main`).

Squashed from the previous `feat/vertical-recording-view` history; the full prior history is archived locally as `feat/vertical-recording-view-history`.

##### What's in it

- **Vertical recording view**: webcam overlay gained a `layout` (`overlay` bubble or `split` bottom band with `splitHeight`). The screen cover-fits its area in both layouts and follows the recorded pointer, with a new Follow cursor toggle. Untouched legacy projects keep the contain fit.
- **Zoom timeline lanes**: zoom regions carry `trackIndex`; new zooms take the lowest free lane, higher lanes win on overlap, and connected pans only chain within a lane.
- **Source picker polish**: our own windows and blank helper surfaces are never listed, and the picker closes when the HUD hides or closes.
- **Fork upkeep**: fork release-feed URLs in tests, fork announcement feed, postinstall context propagation for nested native helper builds, and the `skip-release` label check in the release workflow.

##### Verification

- `npm run typecheck` clean
- Rebased onto `main` after #2; tree is byte-identical to the previously tested branch
- Full test suite green on the upstream sync that #2 brought in

##### Camera policy update (later commits)

- **Vertical frames cover-fit and lock the pointer to center**: a 9:16 frame can only show a landscape screen as a thin strip, so it covers instead and keeps the pointer centered for both explicit zoom regions and the pointer follow. Landscape keeps the whole screen and only pans for explicit zooms.
- **Mask-aware per-axis clamping**: automatic camera focus is clamped against the real video content bounds (`stage / scale / mask`) instead of source-relative margins that ignored the cover-fit overflow. This keeps the project background from showing during pans and stops the pointer being pushed off frame near the source edges.
- **Post-spring guard everywhere**: the composed pose is pulled back if the spring would let the pointer leave the frame, without resetting the spring. Applied in the preview, both exporters and the native zoom telemetry.
- **Shared wiring**: preview sampler, modern/legacy exporters and the native zoom telemetry all receive the stage, mask and pointer, and the native static backend uses the same cover-fit policy as the editor preview.

##### Export filter-area fix (6287a942)

- **Root cause of the remaining background bleed in 9:16 exports**: the zoom motion-blur filter area was the stage rect in the camera container's local space. Pixi transforms `filterArea` by the container's world transform, so as soon as the camera panned or zoomed, the filter pass covered a region that no longer matched the video and clipped the drawn video to a sliver, exposing the project background around it.
- The filter area is now sized from the content mask rect in both the modern and legacy exporters, with a regression test (`modernFrameGeometry.test.ts`).
- Verified on a clean 1080p export of the repro project: project background visible in 0 / 637 frames.
- Exporter suite green (72 files / 755 tests). The native Swift-compile capture tests remain flaky under parallel load (build timeouts), unrelated to this change.

##### Pointer-locked tracking (0795b884)

- **Zoom happens where the pointer is**: in vertical framing a zoom region now only changes the scale around the pointer's current position. It no longer pulls the camera to the region's stored focus, and the envelope translation follows the interpolated scale instead of fading in from the neutral view. Manual regions keep their explicit framing.
- **Stiffer follow spring**: the pointer-locked follow uses a stiff, near-critically damped spring so the camera stays on the cursor during fast moves; the zoom scale keeps the configured smoothness.
- **Adaptive push-in**: near a content edge a unit-scale cover fit cannot center the pointer, so the camera pushes in just enough to center it, capped at 2.2x.
- Editor preview now sizes the blur filter area from the content mask too (it had the same filter-pass clipping bug as the exporters).
- Verified on a 903-frame 1080p export: project background in 0 frames, pointer inside the frame on every frame.

- **Export label**: the editor's Publish button is now labelled Export, matching what it does in this fork (local export only).

#### Caret-following typing zooms, fork update guard and Accessibility prompt ([#4](https://github.com/StarkDroid/Recordly/pull/4)) by @StarkDroid

##### Summary

- Capture typing activity without storing keys or text. On macOS the listen-only keyboard tap reads the focused element's caret bounds through Accessibility (never the text); Windows/Linux use the uiohook keyboard stream with modifier, shortcut, repeat and navigation filtering.
- Typing samples keep the pointer position for cursor rendering and attach `typingFocus` for framing. They become explicit zoom candidates at the caret, outrank clicks in a cluster, and suggested zooms carry `follow: "typing"`.
- The shared follow camera tracks the caret instead of the pointer inside those regions: it pans when the caret leaves the safe zone and holds the last position through zoom-out before returning to pointer behavior. Saved projects keep the flag. Click bounce/ripple stays click-only.
- Local mode (`LOCAL_MODE`) now skips the upstream update feed, hides the Help update item and makes the release-version IPC handlers inert, so a fork build never installs an upstream release over itself.
- The permission dialog triggers the macOS Accessibility prompt once when it opens (if missing) instead of waiting for a second click.

##### Testing

- `npx tsc --noEmit` and Biome pass.
- Targeted suites pass: cursor capture/parsing/persistence, interaction candidates, zoom suggestions, follow camera, scene motion, auto-apply and manual suggest flows, project persistence, updater and onboarding permissions.
- Full suite: 548 test files / 6291 tests passed. The two failures in one run were the known parallel-timing native Swift suites, and all five pass when rerun individually.
- Native caret capture verified against real text fields: TextEdit emits caret coordinates, and terminal-style text views are recovered through the one-character range fallback.

### Refactoring

#### Share the device list, HUD popover and announcement loading code ([#3](https://github.com/StarkDroid/Recordly/pull/3)) by @StarkDroid

Follow-up to #1: the duplication clusters that were deliberately left alone there, now extracted on their own branch.

##### What's shared now

- **`useMediaDeviceList`** (`src/hooks/useMediaDeviceList.ts`): one enumeration state machine behind `useVideoDevices` and `useMicrophoneDevices` - single in-flight load, `devicechange` listener, unmount safety. Each picker now only supplies its loader, label fallback and selection policy (the microphone keeps its non-default preference).
- **`useHudPopoverState`** (`LaunchPopoverCoordinator.tsx`): open state and the one-popover-at-a-time change handler for the countdown, project, mic and webcam HUD popovers.
- **`loadAnnouncementFeed`** (`src/components/announcements/announcementFeed.ts`): bundled+remote feed fetch, parse and eligibility selection shared by the announcement banner, live notifications and dialog.

##### Deliberately not extracted

`useAudioRegionCommands` / `useZoomRegionCommands`: the shared part is the "selecting one clears the others" semantics that spans ~10 files (captions, clips, annotations, project lifecycle). A generic hook would need half a dozen injected setters and make the timeline wiring harder to follow, so the two hooks stay parallel.

##### Verification

- `npm run typecheck` and `npm run lint` clean
- Full suite green except the two known native Swift-build timeout flakes (`AudioSampleQueue`, `ScreenCaptureKitRecorder.quality`)
- No UI changes: every label, clamp and conditional is preserved

### Changes

#### Patch dependency advisories and make the NVIDIA helper optional on install ([#5](https://github.com/StarkDroid/Recordly/pull/5)) by @StarkDroid

##### Summary
- Applied non-breaking `npm audit fix` updates: vite 6.4.6 (critical dev-server RCE), terser 5.51.4, tar 7.5.24, plus electron-builder / electron-updater patch bumps.
- Pinned `semver` to 7.8.6 and overrode electron-updater's `~7.7.3` copy so the patched version is used.
- The NVIDIA CUDA compositor is now optional during `postinstall`: it warns and continues when the SDK or a staged helper is unavailable. Release builds still fail.

##### Verification
- `npm run typecheck` passes.
- `npm test`: 6168 passed; 5 Windows-only failures (temp-dir EPERM/ENOTEMPTY and a POSIX path expectation), unrelated to these changes.
- `npm audit --omit=dev`: 0 vulnerabilities. 13 dev/build-tooling advisories remain in the electron-builder chain and tar; npm's only fix would downgrade electron-builder.
