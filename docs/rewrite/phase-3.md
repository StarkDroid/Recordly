# Phase 3 - editor parity

Phase 3 has started with the project library and a playback shell for a single
recording. Timeline editing, styling and export come next.

## Delivered

- Editor opens into a **Projects** library that scans
  `%USERPROFILE%\Videos\Recordly`.
- Recordings show their generated thumbnail, timestamp and size.
- Open, delete and reveal actions are backed by typed Tauri commands.
- Clicking a recording opens a frameless editor shell with:
  - recording title and metadata
  - native video preview with play/pause
  - seek bar and time readout
  - timeline clip strip
  - inspector showing file, date and cursor-track availability
- The asset protocol is enabled and scoped to the user's Videos directory so
  the preview can stream the MP4 without copying it.
- The editor window still owns the custom minimize/maximize/close controls.

## Backend commands

`list_recordings`, `delete_recording`, `reveal_recording`.

`RecordingEntry` contains the MP4 path, thumbnail and cursor sidecar paths,
created timestamp and byte size. Paths are validated against the Recordly
library before delete or reveal.

## Known gaps

- Editing tools, undo/redo and export are disabled placeholders.
- Timeline supports one clip and seeking only; no trim, split or tracks.
- Project files, autosave, recovery and relinking are not ported.
- Library filtering, sorting and search are not ported.

## Next

1. Timeline zoom, pan and multi-track clip model.
2. Trim, split, merge, reorder and snapping.
3. Scene inspector, backgrounds, frames and cursor styling.
4. Annotations, captions and audio tracks.
5. Projects, autosave, recovery and library presets.
