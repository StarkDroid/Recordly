# Recordly rewrite

Recordly is a screen recorder and video editor. This tree is the Tauri 2 +
Svelte 5 rewrite of the original Electron + React app. The legacy app stays
runnable at `E:\Recordly` as the parity reference; do not modify it unless a
task explicitly says so.

## Layout

- `apps/desktop/` - the desktop app.
  - `src/` - Svelte 5 renderer (`surfaces/` for windows, `lib/` for shared code).
  - `src-tauri/` - Rust host, recording pipeline and editor/export backend.
    - `src/` - commands and platform code.
    - `crates/recordly-core` - platform-neutral contracts and tests.
    - `resources/` - ffmpeg/ffprobe, bundled wallpapers and onboarding media.
- `docs/rewrite/` - architecture, parity inventory, phase notes and todos.
- `ISSUES.md` - user-facing open/resolved list and roadmap.

## Commands

Run from `apps/desktop`:

```powershell
npm run tauri:dev      # full app
npm run dev           # renderer only, every surface via ?windowType=
npm run check         # svelte-check
npm run verify        # check + production build + bundle budget
npm run test:visual   # Playwright snapshots and UI behaviour
npm run tauri:build   # release NSIS installer
```

Rust:

```powershell
cd src-tauri
cargo test
cargo clippy --all-targets -- -D warnings
```

Always leave the machine free of dev servers and app processes when a task
finishes, so the next `tauri:dev` run is clean.

## Architecture rules

- Windows are separate webviews. Rust creates and positions them through
  `window_manager`; the renderer picks its surface from `?windowType=`.
- Renderer/backend communication goes through typed wrappers in
  `src/lib/bridge.ts` and registered Tauri commands in `src-tauri/src/lib.rs`.
- Shared renderer preferences live in `src/lib/settings.svelte.ts`. Do not add
  new ad-hoc `localStorage` keys; extend the typed store and its migration.
- Media that ffmpeg must read (ffmpeg, wallpapers, onboarding demo) belongs in
  `src-tauri/resources`, not `public/`. Resolve it through a command and load
  it in the webview with the asset protocol.
- Fonts and images used only by the renderer live in `src/assets`.
- Reuse the original assets, strings, layout, motion and fonts from the legacy
  app. OS font rasterisation differences are acceptable; everything else is
  not.
- No cloud, account, billing, sharing or announcement features.
- No placeholders. A visible control either works or is removed.

## Code style

- Svelte 5 runes (`$state`, `$derived`, `$effect`), TypeScript, tabs, double
  quotes in TS/Svelte.
- Rust: `cargo fmt`, clippy clean, `Result<_, String>` at command boundaries.
- Match surrounding naming and structure. Extract a component when a panel
  gains its own state; keep a single source of truth for shared state.
- Write comments only when they explain a non-obvious decision. Do not leave
  notes about the process, the agent or future intentions in the code.
- Keep `Editor.svelte` coherent: new independent panels should become their
  own component rather than growing the monolith further.

## Testing

- Rust logic gets unit tests next to it; hardware/ffmpeg probes stay `#[ignore]`
  with a reason.
- Renderer behaviour gets a Playwright test in `tests/visual/`.
- Before handing off: `npm run check`, `cargo clippy --all-targets -- -D warnings`,
  `cargo test`, `npm run verify`, `npm run test:visual`.
- Update `docs/rewrite/todos.md`, the phase note and `ISSUES.md` when parity
  status changes.

## Current state

Windows-first. Recording, audio, webcam, editor shell, scene styling, zoom,
annotations, captions, cursor burn-in, export, folders and settings are in.
Remaining parity work is tracked in `ISSUES.md` and `docs/rewrite/todos.md`.
