# Rewrite architecture

## Goals

- Same product, same design language, same features.
- No Electron and no React in the shipped app.
- Windows first; macOS and Linux after Windows parity.
- A media core that can be tested without a renderer.
- Smaller installer, lower idle memory and faster cold start than the reference.

## Process model

```
Recordly.exe (Rust)
├── Tauri host
│   ├── window lifecycle, tray, menus, updater, deep links
│   ├── command router and event bus
│   └── recordly-platform-windows
│       ├── WGC / Desktop Duplication capture
│       ├── WASAPI microphone and loopback audio
│       ├── cursor telemetry and click events
│       └── Media Foundation / FFmpeg export
├── recordly-core
│   └── platform-neutral capture, audio, cursor, export and timeline contracts
└── WebView2 renderer (Svelte 5)
    ├── editor, HUD, source selector, countdown, onboarding
    └── typed bridge: invoke(command) + event subscriptions
```

The renderer has no Node.js integration. It cannot read files, spawn processes or
open sockets except through commands declared in `src-tauri/capabilities`.

## Windows

Tauri creates one window per surface. The reference uses a `windowType` query
parameter, and the rewrite keeps that convention so the renderer can share a
single Vite entry while the Rust side owns geometry and window behavior.

| Label | Query | Notes |
| --- | --- | --- |
| `main` | `editor` | Frameless, full work area, custom controls |
| `hud` | `hud-overlay` | Transparent, always on top, click-through |
| `source-picker` | `source-selector` | Centered modal |
| `countdown` | `countdown` | 200×200 overlay |
| `update-toast` | `update-toast` | Top-center toast |
| `capture-picker` | `capture-picker` | Per-display overlay |
| `onboarding` | `onboarding` | Square permission flow |
| `onboarding-intro` | `onboarding-intro` | Logo reveal |
| `permission-accessory` | `permission-accessory` | Parent-owned callout |

Window state, monitor changes, DPI changes, fullscreen and always-on-top behavior
live in Rust. The renderer reports intent; it does not guess geometry.

## Crates

| Crate | Responsibility |
| --- | --- |
| `recordly-core` | Serde types and traits for capture, audio, cursor, export and timeline. No OS APIs. |
| `recordly-platform-windows` | WGC, Desktop Duplication, WASAPI, cursor hooks and monitor enumeration. |
| `recordly-export` | Frame composition, encoders, muxing, GIF and caption burn-in. |
| `recordly-desktop` | Tauri commands, window manager, tray, updater and app lifecycle. |

Only `recordly-core` exists in Phase 0. The other crates are added when their
first backend lands, so the workspace never contains placeholder binaries.

## Renderer

- Svelte 5 runes for local state, stores only for cross-window or app-wide state.
- Tailwind 4 with the tokens in `docs/rewrite/design-tokens.json`.
- No HeroUI. Buttons, dialogs, sliders, switches and menus are small local
  primitives that match the reference geometry and motion.
- Feature folders mirror the reference editor so parity reviews can compare
  like for like: `editor/`, `timeline/`, `settings/`, `library/`, `export/`,
  `captions/`, `recording/`, `onboarding/`.
- Project files keep the reference JSON schema. A version field and migration
  layer prevent old projects from breaking.

## Bridge

Every native capability gets a typed command and, when it streams, an event.

```ts
type CommandMap = {
  app_version: { input: void; output: string };
  core_info: { input: void; output: CoreInfo };
  // capture, recording, project, export, captions...
};
```

Rules:

- Commands return serializable values and typed errors.
- Long-running work reports progress through events with a request id.
- The renderer never receives raw OS handles.
- Every command is covered by a Rust test or a contract test.

## Security

- CSP locks scripts to the bundled app, with no remote code.
- Capabilities are per window and minimal.
- Updates are signed and verified before install.
- The renderer cannot navigate away from the app origin.
- User files are accessed through explicit commands, not arbitrary paths.

## Migration phases

| Phase | Scope | Exit criteria |
| --- | --- | --- |
| 0 | Foundation, tokens, contracts, parity inventory | Shell launches; core tests pass; docs and CI exist |
| 1 | Window manager, onboarding, permissions, tray | All windows open with reference geometry |
| 2 | Capture, audio, cursor, HUD, recording persistence | Record a display and a window end to end |
| 3 | Editor playback, timeline, project save/load | Open, edit, trim and save a recording |
| 4 | Settings, annotations, captions, backgrounds | Reference editor features reach parity |
| 5 | Export | MP4, GIF, audio muxing, captions, progress and cancel |
| 6 | Packaging, updates, signing | Signed installer and update path |
| 7 | Parity hardening | Visual, behavioral and performance acceptance |

## What is intentionally not here

Electron IPC, React context providers, HeroUI, Supabase, Stripe, Cloudflare
share workers, the hosted viewer and the preview update channel. Removing them is
part of the product, not a regression.
