# Recordly rewrite

Recordly is being rebuilt as a Tauri 2 desktop app with a Svelte 5 renderer and a
Rust media core. The Electron main process and the React renderer are reference
implementations only; they are not part of the target architecture.

## Status

Phase 0 is the foundation phase. It does not port editor features yet. It
establishes the branch, the app shell, the design-token source of truth, the
media-core contracts, the parity inventory and the quality gates.

| Area | State |
| --- | --- |
| Tauri 2 shell | Scaffolded and launching on Windows |
| Svelte 5 renderer | Scaffolded with Vite 8, TypeScript and Tailwind 4 |
| Design tokens | Extracted from the current packaged dark theme |
| Rust media core | Contract crate with capture, audio, cursor, export and timeline types |
| Windows capture/audio/export backends | Not ported yet |
| Legacy Electron/React app | Kept runnable as the parity reference |
| CI and visual regression | Scaffolded, budgets being calibrated |
| Reference screenshots | Captured for every window state |

Phase 0 is complete except for an accessibility smoke test and recorded
reference clips. Phase 1 (window manager, onboarding, permissions, tray) is next.

## Progress log

### 2026-12-03

- Phase 0 scaffolded: Tauri 2 host, Svelte 5 renderer, design tokens, brand
  assets and `recordly-core` contracts.
- MSVC toolchain installed; release build and NSIS installer verified.
- Quality gates added: CI workflow, Playwright visual test, bundle budget and
  startup/memory measurement.
- Release baseline captured: 4.46 MB binary, 1.59 MB installer, ~90 ms warm
  startup and ~182 MB idle private memory.
- Reference screenshots captured for every window state, plus editor main,
  export, annotation, home and settings surfaces.
- Signing deliberately deferred until the port is complete.


## Layout

```
apps/desktop/                 Tauri + Svelte app
  src/                        Svelte renderer
  src-tauri/                  Tauri host (Rust)
    crates/recordly-core/     Platform-neutral media contracts
src/                          Legacy React renderer (reference)
electron/                     Legacy Electron host (reference)
services/                     Legacy cloud services (removed from the product)
docs/rewrite/                 Rewrite architecture, parity and signing docs
```

## Prerequisites

- Windows 11 with WebView2 Runtime
- Node.js 22 or newer
- Rust stable with the MSVC toolchain
- Visual Studio 2022 Build Tools with **Desktop development with C++**
- Git

The MSVC toolchain is installed and the release build is verified. The GNU Rust
toolchain can still build the shell as a development fallback, but its linker
emits a manifest-merge warning; release artifacts must be produced with MSVC.

## Run

```powershell
cd apps/desktop
npm install
npm run tauri:dev
```

Renderer-only development:

```powershell
cd apps/desktop
npm run dev
```

Build the renderer and the desktop bundle:

```powershell
cd apps/desktop
npm run check
npm run build
npm run tauri:build
```

## Guardrails

- No Electron and no React in `apps/desktop`.
- The renderer never calls a platform API directly; all native work goes
  through a typed Tauri command or event.
- The design language comes from the tokens in `docs/rewrite/design-tokens.json`
  and `apps/desktop/src/app.css`.
- Cloud accounts, billing, shared links and announcements are intentionally
  removed. They are not parity targets.
- The legacy app stays runnable until the rewrite reaches parity; do not delete
  reference code before its replacement is verified.

## Documents

- [Todos](todos.md)
- [Parity inventory](parity-inventory.md)
- [Architecture](architecture.md)
- [Design tokens](design-tokens.json)
- [Phase 0](phase-0.md)
- [Reference baseline](reference-baseline.md)
- [Reference screenshots](reference/README.md)
- [Performance](performance.md)
- [Code signing](signing.md)
