# Releasing Recordly

This fork releases from its own repository (`StarkDroid/Recordly`). Each merged
pull request becomes a release; there is no separate manual version bump.

## Versioning

`scripts/release-from-pr.mjs` reads the merged PR and decides the semver bump:

1. An explicit label wins: `release:major`, `release:minor`, `release:patch`
   (plain `major` / `minor` / `patch`, or any label containing `breaking` for a
   major bump, also work).
2. Otherwise the PR title is read as a conventional commit: `feat!:` / `fix!:`
   (or a `BREAKING CHANGE` note in the description) is **major**, `feat:` is
   **minor**, everything else is **patch**.
3. A patch on a prerelease finalizes it: `2.0.0-beta.3` + patch becomes `2.0.0`.

A PR labeled `skip-release` does not release at all: the `Release on merge`
workflow skips it. Use it for upstream syncs and other mechanical merges.

The version lives in `package.json` (and `package-lock.json`). The app reads it
through Electron's `app.getVersion()`, so the in-app version, installer names and
update metadata all follow the released tag.

## What a release does

`npm run release -- --pr <number>` (or the `Release on merge` workflow, which runs
automatically when a PR is merged into `main` or `feat/local-production`):

- prepends the PR description to `CHANGELOG.md` under `## vX.Y.Z - YYYY-MM-DD`,
- bumps `package.json` / `package-lock.json`,
- commits `chore(release): vX.Y.Z`, tags `vX.Y.Z`, and pushes the branch and tag,
- creates the GitHub release titled `vX.Y.Z` with the PR description as its notes.

Useful options:

```bash
npm run release -- --pr 42 --dry-run          # print version and changelog entry
npm run release -- --pr 42 --bump minor       # force a bump
npm run release -- --pr 42 --draft --no-push  # local commit + tag only
```

A PR without labels and a non-conventional title is a patch release. Label the
PR before merging if it deserves a minor or major bump.

## Building installers

Releases only create the tag, changelog and GitHub release. Build platform
installers on the matching OS and upload them to the release:

```bash
npm run build:win      # Windows
npm run build:mac      # macOS
npm run build:linux    # Linux
```

The `publish` target in `electron-builder.json5` points at
`StarkDroid/Recordly`, so update metadata (`latest.yml`, `latest-mac.yml`,
`latest-linux.yml`) is picked up by `electron-updater` from our own releases.
