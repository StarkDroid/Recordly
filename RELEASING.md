# Releasing Recordly

This fork releases from its own repository (`StarkDroid/Recordly`). Each
release bundles every merged pull request that is not yet covered by an earlier
release tag, so a missed or failed run is recovered by the next one. There is no
separate manual version bump.

## Workflow

`.github/workflows/release-on-merge.yml` runs when a PR is merged into `main`
(or `feat/local-production`). It checks out the base branch and runs
`scripts/release-from-pr.mjs`, which:

1. Finds the latest reachable `vX.Y.Z` release tag.
2. Collects merged PRs on the current branch whose merge commit is not in that
   tag, excluding PRs labeled `skip-release`.
3. Releases them together under one version: bumps `package.json` and
   `package-lock.json`, prepends a grouped `CHANGELOG.md` entry, commits
   `chore(release): vX.Y.Z`, tags `vX.Y.Z`, pushes the branch and tag, and
   creates the GitHub release with the grouped notes.

If there are no unreleased merged PRs, the script exits without changes, so the
next merge (or a manual `workflow_dispatch` run from the Actions tab) is always
safe. The workflow also accepts an optional `bump` input (`patch`, `minor` or
`major`) when dispatched manually.

## Versioning

The bump is the highest bump across all PRs in the release (`major` > `minor` >
`patch`). For each PR:

1. An explicit label wins: `release:major`, `release:minor`, `release:patch`
   (plain `major` / `minor` / `patch`, or any label containing `breaking` for a
   major bump, also work).
2. Otherwise the PR title is read as a conventional commit: `feat!:` / `fix!:`
   (or a `BREAKING CHANGE` note in the description) is **major**, `feat:` is
   **minor**, everything else is **patch**.
3. A patch on a prerelease finalizes it: `2.0.0-beta.3` + patch becomes `2.0.0`.

A PR labeled `skip-release` is never released and never appears in the
changelog. The workflow skips it and unreleased scans ignore it, so use that
label for upstream syncs and other mechanical merges. A merged PR without that
label that was not released (failed workflow, direct merge, no CI) is picked up
by the next release automatically.

The version lives in `package.json` (and `package-lock.json`). The app reads it
through Electron's `app.getVersion()`, so the in-app version, installer names and
update metadata all follow the released tag.

## Changelog format

Entries in `CHANGELOG.md` are grouped by PR title type (`Features`, `Fixes`,
`Performance`, `Refactoring`, `Build`, `Maintenance`, `Documentation`, `Tests`,
and `Changes` for everything else), newest release first. Each PR gets a heading
with its cleaned title and link, followed by its PR description (headings
demoted to stay nested). The same grouped content becomes the GitHub release
notes, followed by the version and PR links. The PR title and description remain
the source of truth, so write both clearly before merging.

## Manual release

Run from an up-to-date `main` with a clean working tree:

```bash
npm run release -- --dry-run          # print pending PRs, version and changelog entry
npm run release                       # release every unreleased merged PR
npm run release -- --pr 42            # release one specific merged PR only
npm run release -- --pr 42 --bump minor
npm run release -- --dry-run --bump major
npm run release -- --draft --no-push  # local commit + tag only
```

`npm run release` without arguments is the recovery command for unreleased
merged PRs, equivalent to dispatching `Release on merge` manually.

## Building installers

Every new release also dispatches `Build release assets`
(`.github/workflows/build-release-assets.yml`) as a reusable workflow. It
builds Windows x64, Linux x64, macOS x64 and macOS arm64 on matching GitHub
hosted runners, then attaches the installers, archives, update metadata
(`latest.yml`, `latest-linux.yml`, merged `latest-mac.yml`), FFmpeg source
archives and checksums to the GitHub release. If a build job fails, rerun it or
dispatch the workflow manually for the release tag:

```bash
gh workflow run build-release-assets.yml -f tag_name=v2.1.0 --repo StarkDroid/Recordly
```

If the fork's Actions tab shows a banner that Actions are disabled, re-enable
them there first. GitHub disables Actions on idle or new forks and keeps
reporting the repository permissions API as enabled while dispatch returns
HTTP 422.

Hosted runners produce unsigned artifacts unless signing is configured later.
The NVIDIA CUDA compositor is an optional export helper: builds and packaged
smoke tests skip it with a warning when CUDA Toolkit + NVIDIA Video Codec SDK
are not available (including on GitHub hosted Windows runners and default local
builds). The regular GPU export helper is still bundled. Set
`RECORDLY_REQUIRE_NVIDIA_HELPER=1` to make a missing CUDA compositor a build or
smoke-test error; stage the SDK on the machine to include it.

To build locally on the matching OS instead:

```bash
npm run build:win      # Windows
npm run build:mac      # macOS
npm run build:linux    # Linux
```

`build:win` and `build:linux` run `build:ffmpeg-source` first: it verifies an
existing pinned FFmpeg/FFprobe build and corresponding sources and skips the
compile when they are already present. On Windows the first run needs an MSYS2
UCRT64 toolchain (set `RECORDLY_MSYS2_ROOT` if it is not at `C:/msys64`) with
`make`, `diffutils`, `perl`, `mingw-w64-ucrt-x86_64-gcc`,
`mingw-w64-ucrt-x86_64-nasm` and `mingw-w64-ucrt-x86_64-pkgconf`; the GitHub
workflow installs the same packages. On Linux install `build-essential`,
`binutils`, `diffutils`, `nasm`, `perl`, `pkg-config` and `zsync`.

The `publish` target in `electron-builder.json5` points at
`StarkDroid/Recordly`, so update metadata (`latest.yml`, `latest-mac.yml`,
`latest-linux.yml`) is picked up by `electron-updater` from our own releases.
