# Changelog

Every release collects the merged pull requests not covered by an earlier release tag, with entries grouped from their titles and descriptions.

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

