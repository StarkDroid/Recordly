# Recordly desktop app

Tauri 2 host with a Svelte 5 renderer. See `../../docs/rewrite/README.md` for the
rewrite overview and parity plan.

## Commands

```powershell
npm install
npm run dev          # Vite renderer only
npm run check        # svelte-check
npm run build        # production renderer bundle
npm run tauri:dev    # Tauri + Vite
npm run tauri:build  # NSIS installer
```

## Requirements

- Node.js 22+
- Rust stable, MSVC toolchain
- Visual Studio 2022 Build Tools with Desktop development with C++
- WebView2 Runtime (included with Windows 11)

The GNU Rust toolchain can build the shell as a fallback, but release builds must
use MSVC.

## Layout

```
src/                  Svelte renderer
src/lib/              renderer utilities and typed bridge code
src/assets/           brand and bundled fonts
src-tauri/            Tauri host
src-tauri/crates/     Rust crates
```

## Current state

Phase 0: the shell, design tokens, window-type convention and media-core
contracts exist. Product features are still ported in later phases. The legacy
Electron app at the repository root remains the parity reference.
