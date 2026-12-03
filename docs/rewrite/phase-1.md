# Phase 1 - windows, onboarding, permissions, tray

Phase 1 ports the application shell around the editor: every window type, the
launch surfaces, the tray and the single-instance lifecycle. It deliberately
does not capture, record, edit or export media yet.

## Delivered

### Window manager

`apps/desktop/src-tauri/src/window_manager.rs` owns one Tauri webview per
surface with the reference `?windowType=` contract:

| Kind | Label | Geometry | Chrome |
| --- | --- | --- | --- |
| `editor` | `editor` | Primary work area | Frameless, black, min 800x600 |
| `hud-overlay` | `hud-overlay` | Primary work area | Transparent, frameless, always on top |
| `source-selector` | `source-selector` | 620x640 centered, 420-760 high | Transparent, resizable, always on top |
| `countdown` | `countdown` | 200x200 centered | Transparent, no taskbar |
| `update-toast` | `update-toast` | 420x236, 16 px above the bottom center | Transparent, no taskbar |
| `capture-picker` | `capture-picker-*` | One window per display | Transparent, no taskbar |
| `onboarding` | `onboarding` | Square, 85% of work-area height | Frameless, `#111214` |
| `onboarding-intro` | `onboarding-intro` | Full display | Transparent, click-through |
| `permission-accessory` | `permission-accessory` | 368x264 beside the owner | Transparent, no taskbar |

Geometry lives in the pure `geometry.rs` module and is covered by unit tests.
Tauri's builder removes decorations, and a small Win32 pass strips the caption
bits that Windows re-adds to non-resizable transparent windows.

### Startup

1. Create the editor-ready HUD hidden.
2. Create the full-display logo reveal.
3. The reveal calls `finish_onboarding_intro` after its hold, which closes the
   backdrop and shows the HUD.
4. A thread closes the backdrop after eight seconds if the renderer never
   reports.

Windows needs no permission prompt, so the onboarding window is available for
design preview but is not part of the normal launch path.

### HUD

- Full-work-area transparent window with an always-on-top bar.
- The renderer reports interactive rectangles; a cursor watcher toggles
  `ignore_cursor_events` as the pointer enters the bar, popovers or webcam.
- Idle controls: record, source, audio, camera, countdown, home, hide.
- Recording controls: stop, timer, pause/resume, discard.
- Popovers: computer audio + microphone devices, webcam devices, countdown
  delay.
- The HUD is hidden while the editor, countdown, update toast or capture picker
  is open. Windows does not compose a full-screen layered WebView over another
  WebView reliably; hiding preserves the reference visuals and prevents a black
  overlay. Restoring happens when the last surface closes unless the user hid
  the bar explicitly.

### Source selector and capture picker

- Displays and top-level windows are enumerated on Windows; thumbnails come
  from GDI/PrintWindow at 320x180 and are returned as data URLs.
- Windows device names are mapped to `Built-in Display` / `Display N`, and the
  installer's own HUD/overlay windows are filtered out.
- Selecting a source broadcasts `recordly://selected-source` and updates the
  HUD.
- The capture picker supports whole-display and drag-area selection and reports
  the area through `accept_capture_area`.

### Onboarding and permissions

- `permission_status` reports screen, accessibility, microphone and camera as
  granted on Windows and requires no onboarding.
- The onboarding surface ports the permission recovery design with the bundled
  demo artwork.
- The intro ports the reference WebGL glass reveal: the same signed distance
  field, spring timeline, refraction shader, 400 ms hold and 180 ms release.
- The permission accessory ports the drag target layout. Native macOS dragging
  lands with the macOS port.

### Tray and lifecycle

- Tray icon with Open Recordly / Quit, switching to Show Controls / Stop
  Recording while a recording state is active.
- Stop-from-tray emits `recordly://stop-recording`; the HUD consumes it.
- Tray and single-instance callbacks run off the main thread before touching a
  window, avoiding a synchronous wait on the event loop.
- Single-instance launches focus or restore the HUD.

## IPC surface

Commands: `app_version`, `core_info`, `open_window`, `show_window`,
`hide_window`, `close_window`, `list_windows`, `list_monitors`,
`finish_onboarding_intro`, `permission_status`, `get_recording_state`,
`set_recording_state`, `get_selected_source`, `set_selected_source`,
`accept_capture_area`, `set_hud_interactive_regions`, `quit_app`.

Events: `recordly://stop-recording`, `recordly://selected-source`,
`recordly://capture-area`, `recordly://recording-owner-lost`,
`recordly://intro-finished`.

## Known gaps

- HUD bar drag inside the full-screen window, capture protection and floating
  webcam preview need the capture pipeline.
- Window thumbnails use GDI/PrintWindow; Windows Graphics Capture will replace
  them and provide live window tracking.
- The update toast renders preview payloads from the query string until the
  update feed exists.
- The intro soundtrack is not ported; the visual reveal is.
- macOS permission probes and the native permission-accessory drag are not
  implemented.

## Verification

- `cargo test` covers window geometry, HUD hit-testing and Windows permission
  state.
- `cargo clippy --all-targets -- -D warnings` is clean.
- `npm run check` and `npm run build` are clean.
- Manual Windows pass: logo reveal, HUD idle/recording, mic and countdown
  popovers, source selection, editor open/close with HUD restore, countdown
  window without native chrome, and capture-picker area drag.
