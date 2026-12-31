# AGENTS.md

Guidance for agents (and humans) working in this repository.

## What this repo is

Recordly is an open-source desktop screen recorder and demo-video editor built with
Electron, React, Vite and TypeScript. This repository is a personal fork of
[`webadderallorg/Recordly`](https://github.com/webadderallorg/Recordly), published at
[`StarkDroid/Recordly`](https://github.com/StarkDroid/Recordly).

## Remotes and branch policy

| Remote | URL | Role |
| --- | --- | --- |
| `origin` | `https://github.com/webadderallorg/Recordly.git` | Upstream project (read-only for us) |
| `fork` | `https://github.com/StarkDroid/Recordly.git` | Our fork (push target) |

Only two long-lived branches should exist, locally and on the fork:

- `main` - our integration and release branch. It carries upstream history plus
  our work (merged from `feat/local-production` on 2026-12-11). Feature work
  lands here via merges from short-lived `feat/*` branches.
- `feat/local-production` - retired after the merge above; kept on the fork as a
  historical record. Do not add new work to it.

Everything else (feature branches, PR mirrors, the retired `rewrite/tauri` Tauri
rewrite) is disposable. PR heads are fetched temporarily as `pr/<number>` refs when
integrating a PR, and deleted afterwards.

## What we've done on this fork

- Made the app usable as an account-free local production build: the upstream
  account, billing and cloud-share UI stays in the tree but is disabled by the
  `LOCAL_MODE` flag (`src/lib/localMode.ts`, on by default; set
  `VITE_RECORDLY_LOCAL_MODE=false` to get upstream behavior). Local mode also
  brings list-based screen source picking, detached webcam preview, and local
  caption sidecar export.
- Show the logo reveal on every fresh app launch.
- Integrated helpful open PRs on top of upstream: #1088, #1172, #1354, #1355,
  #1365, #1385, #1387, #1389, #1391, #1392, #1393, #1394 (some were refreshed
  later when the upstream PR got new commits), plus the December 2026 batch:
  #1402, #1405, #1408, #1412, #1416, #1417, #1419, #1421, #1422, #1423 and a
  #1391 refresh. Deliberately skipped #1420 (conflicts across the recording
  pipeline) and #1401 (conflicting upstream); revisit if they are rebased.
  The 2026-12-15 upstream sync also brought #1369 (Windows area capture) and
  #1437 (zoom-independent cursor size) via `main`; #1441 (billing preview) and
  #1438 (MCP draft) were skipped as gated-off surface / draft.
  The 2026-12-31 upstream sync brought the annotation scene/model rewrite,
  shortcut capture annotations, caption masks/redaction, iOS USB capture and
  phone source menus, Wayland/Linux fixes and native Metal export via
  upstream `main` (`ba870ff3`). Fork drawing annotations were ported into the
  new annotation model/scene pipeline, and zoom lanes, split webcam layout,
  floating HUD webcam preview, local source picker and `LOCAL_MODE` gates were
  preserved. PR triage on the same day refreshed #1387, #1392 and #1394 to
  their updated upstream heads and integrated #1505 (restore saved camera/mic
  after restart), #1507 (reserve undo/redo shortcuts), #1523 (Windows
  capitalization-only project renames), #1524 (restore project name after a
  refused rename), #1525 (X11 idle HUD click-through) and #1529 (reuse
  `Intl.NumberFormat` in timeline blocks). Skipped #1504 (overlaps fork
  vertical pointer follow), #1510 (audio timing/export overlap), #1512
  (conflicts with current HUD popover API), #1513/#1514/#1515/#1516/#1517/
  #1518/#1520 (large upstream integration PRs overlapping fork-customized
  launch, annotation, timeline, recording and export code), #1530 (stacked on
  #1515), and the newer commits on already-integrated #1391/#1421/#1422/#1423
  (conflict-heavy refreshes over fork-customized code; revisit individually).
- Track upstream `main` regularly and merge it into `main`. Prefer keeping
  upstream code and gating our differences behind `LOCAL_MODE` over deleting
  upstream code.
- Retired the Tauri rewrite (`rewrite/tauri`) in favor of the Electron app.
- Merged `feat/local-production` into `main`; new work happens on `feat/*`
  branches cut from `main`.
- Added a vertical recording view: webcam overlay settings gained a `layout`
  (`overlay` bubble or `split` bottom band with `splitHeight` percent). In both
  layouts (once Overlay is explicitly picked with the webcam enabled) the screen
  cover-fits its area — full frame for overlay, top region for split — and
  intrinsically follows the recorded pointer (no zoom region required; explicit
  zoom regions still take over when present). Untouched legacy projects keep the
  contain fit. Zoom regions also gained timeline lanes
  (`trackIndex`): new zooms take the lowest free lane, higher lanes win when
  lanes overlap, and connected pans only chain within a lane.
- Own the release pipeline: no upstream contribution templates or package-manager
  workflows. Each release collects every merged PR not yet covered by a release
  tag, bumps semver across the batch, groups the PR titles and descriptions into
  `CHANGELOG.md`, and creates a matching GitHub release (see `RELEASING.md`).

## Local mode

`src/lib/localMode.ts` exports `LOCAL_MODE`. It is enabled in dev/production
builds and disabled under the Vitest runner (so upstream tests keep testing
upstream account flows). Gates live at UI call sites, not inside shared
primitives, so billing components stay testable:

- pricing/auth/account menus, onboarding, shared links and cloud publish are hidden
- automatic update checks, the update menu item, update toasts and the release
  version picker are disabled, so a local build never installs an upstream release
  over the fork
- caption sidecars and export options are available without an account

When adding a new account/share surface from upstream, wrap its entry point in
`!LOCAL_MODE` instead of deleting it.

## Project shape

```
electron/        Electron main process, IPC handlers, native Windows/macOS helpers
  native/        C++/native capture, cursor, GPU export helpers (built locally, never committed)
src/             React renderer: launch/recording HUD, video editor, billing, i18n
  components/    UI by domain (launch, video-editor, billing, auth, ui)
  lib/           Export pipeline, shortcuts, project persistence helpers
services/        Backend services (share server, browser pages, email, supabase)
scripts/         Build, packaging and distribution tooling
docs/            Project and feature documentation
tests/           Playwright/UI tests
public/, icons/, branding/   Static assets
```

Stack notes: Electron main is emitted as CommonJS (`dist-electron/main.cjs`), the
renderer is React + HeroUI + motion, tests are Vitest (`*.test.ts[x]`), and UI tests
are Playwright.

## Commands

```bash
npm run dev            # Vite dev server for the renderer
npm run typecheck      # tsc --noEmit (must pass after every merge)
npm test               # Vitest suite
npm run lint           # Biome
npm run release -- --dry-run  # Preview pending PRs, version and changelog entry
npm run release        # Release all merged PRs not yet covered by a tag
npm run build:win      # Full Windows build (rebuilds native helpers, then packages)
```

Native helper binaries under `electron/native/bin/` are built locally and are
gitignored. `npm run build:platform-native-helpers` rebuilds them for the current
platform. Upstream still tracks its own copies, so after merging `origin/main`
run `git rm -r --cached electron/native/bin` if a merge reintroduces them.

## Known gotchas

- Upstream keeps changing billing/share code. Our branch keeps that code and
  disables it through `LOCAL_MODE`, so merges of `origin/main` should only
  conflict where we added gates. Prefer upstream code plus `!LOCAL_MODE` over
  deleting anything, then run `npm run typecheck` and the affected tests.
- `LOCAL_MODE` is off under Vitest, so upstream account tests keep passing; do
  not gate shared primitives (`UpgradeButton`, `PlusBadge`) inside themselves.
- Webcam split layout is supported by the preview and the modern/legacy shared
  exporters via the shared geometry helpers in `webcamOverlay.ts`. The native
  static-layout exporter already falls back whenever a webcam is enabled, so
  split exports route through the shared renderer automatically.
- Merged PRs may receive new commits upstream. Re-fetch `refs/pull/<n>/head` and
  re-merge instead of assuming the old integration is final. Because earlier
  fork integrations were squashed, refreshing a PR can collide with identical
  changes already in `main`; resolve imports and missing hunks carefully and
  check the feature still renders/works in the UI.
- Recorded drawing annotations live in the upstream annotation scene/model
  pipeline (`src/components/video-editor/annotations/model.ts`), timeline
  `AnnotationLabel`, `PlaybackAnnotations` and the exporter annotation
  renderer. Keep drawing handling with those paths rather than reviving the old
  annotation normalization code.
- `Match current frame` and `Discard and record again` were dropped once during
  an upstream sync conflict resolution; after syncing `EditorShell`/`EditorHeader`,
  confirm their `FrameSampleContext.Provider` and discard dialog/trigger still
  exist. `npm run typecheck` will not catch a missing provider.
- The Windows Vitest baseline has 69 failures in 11 platform-environment suites
  (`agentTrash`, `dockIcon`, `linuxWaylandPointer`, `nativeTranscode`,
  `createUntitledProject`, `windowsStopRecovery`, the `ios/*` storage/helper/
  recovery suites and `iosCapture.integration`): path separator, fsync/EPERM and
  helper-process expectations that assume macOS/Linux. Treat any other failing
  suite as a regression.
- `rewrite/tauri` is gone on purpose; do not resurrect it.

## Working agreement

- Cut feature branches from `main`; merge them back into `main` when green.
- After any upstream or PR merge: run `npm run typecheck` and `npm test`, fix
  integration fallout, and update this file if the shape of the project changes.
- Push finished work to `fork` (`main` and active `feat/*` branches only).
- Merged PRs into `main` or `feat/local-production` are released automatically
  by `.github/workflows/release-on-merge.yml`, which batches every merged PR not
  yet behind a release tag and then calls `.github/workflows/build-release-assets.yml`
  to build and attach platform installers. Label the PR `release:major`,
  `release:minor` or `release:patch` when the title alone does not describe the
  bump. The PR title and description feed the grouped changelog and GitHub
  release notes. A failed or missed release is caught up by the next merge or a
  manual `workflow_dispatch` / `npm run release`; a failed asset build can be
  retried by dispatching `Build release assets` for the release tag.
