# Phase 0 — foundation

Phase 0 makes the rewrite real without porting product features. It establishes
the branch, the shell, the design source of truth, the native contracts and the
gates that keep the rewrite honest.

## Checklist

### Branch and repository

- [x] Fork `StarkDroid/Recordly` and add it as `fork`.
- [x] Branch `rewrite/tauri` from `feat/local-production` at `c42fbb33`.
- [x] Keep the legacy app runnable in `E:\Recordly` as the parity reference.
- [x] Add the rewrite app under `apps/desktop` in a separate worktree.
- [x] Push the phase-0 commit to `fork/rewrite/tauri`.

### Shell

- [x] Tauri 2 host with a frameless main window and custom controls.
- [x] Svelte 5 renderer with Vite 8 and TypeScript.
- [x] Tailwind 4 with the reference dark tokens and DM Sans.
- [x] `windowType` query convention shared with the reference.
- [x] Brand assets copied from the reference.
- [x] App launches on Windows and renders the phase-0 screen.
- [x] Main window geometry matches the reference: full work area, min 800×600,
      background `#000000`.

### Native core

- [x] `recordly-core` crate with capture, audio, cursor, export and timeline
      contracts.
- [x] Config validation and timeline unit tests.
- [x] `core_info` Tauri command wired to the renderer.
- [ ] Windows capture backend.
- [ ] WASAPI microphone and loopback backend.
- [ ] Cursor telemetry backend.
- [ ] Export backend.

### Parity assets

- [x] Feature and window inventory.
- [x] Design tokens extracted from the compiled reference theme.
- [x] Reference baseline metrics.
- [x] Architecture and migration phases.
- [ ] Reference screenshot set for every window state.
- [ ] Recorded reference clips for editor and export comparisons.

### Quality gates

- [x] `svelte-check` passes.
- [x] Renderer production build passes.
- [x] `cargo test -p recordly-core` passes.
- [x] MSVC toolchain verified and release build produced with it.
- [x] CI workflow for renderer, Rust and visual regression.
- [x] Playwright visual regression against the shell.
- [x] Bundle-size budget script.
- [x] Startup and idle-memory measurement script.
- [x] Release performance baseline captured.
- [ ] Accessibility smoke test.

### Packaging and signing

- [x] NSIS installer produced by Tauri.
- [x] Installer and app icons match the reference.
- [ ] Update feed and signature verification.
- [ ] Free OSS signing applications submitted.
- [ ] Windows signing and macOS notarization intentionally deferred until a
      certificate exists.

## Toolchain note

The machine now has the supported MSVC toolchain:

- `stable-x86_64-pc-windows-msvc` is the default and produced the release build
  and NSIS installer.
- `stable-x86_64-pc-windows-gnu` remains available as a development fallback,
  but its linker prints `.rsrc merge failure: multiple non-default manifests`.

Visual Studio Build Tools were installed with the C++ workload:

```powershell
winget install --id Microsoft.VisualStudio.2022.BuildTools `
  --accept-source-agreements --accept-package-agreements `
  --override "--wait --quiet --norestart --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended"
```

Verify:

```powershell
& "C:\Program Files (x86)\Microsoft Visual Studio\Installer\vswhere.exe" `
  -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 `
  -property installationPath
rustup default stable-x86_64-pc-windows-msvc
```

Release artifacts must be built with MSVC. The GNU build is a development
fallback only.

## Acceptance for Phase 0

- `npm run check` and `npm run build` pass in `apps/desktop`.
- `cargo test -p recordly-core` passes.
- The Tauri app launches and the phase-0 screen matches the reference tokens.
- The parity inventory covers every window and feature family.
- CI runs the same checks on a clean Windows runner.
- The next phase can start without reopening foundation decisions.

## Next phase

Phase 1 ports the window manager, onboarding, permissions and tray. The first
feature milestone is opening every reference window with the same geometry,
transparency and always-on-top behavior, then recording a display end to end in
Phase 2.
