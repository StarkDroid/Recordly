# Phase 3 - editor parity

Phase 3 now covers the reference editor shell, project library, scene styling,
timeline editing, annotations, captions, cursor styling, zoom regions and
export. Generated captions, multi-track audio, timeline merge/reorder and
project relinking remain.

## Delivered

- **Projects library** matching the reference:
  - left rail with Record new, Home, Folders and Settings
  - search, All / Last 7 days / Last 30 days, Select and sort
  - project cards with thumbnails, date and size
  - open, reveal, delete and native MP4 import
  - Record new opens the HUD
- **Editor shell** matching the reference:
  - Home breadcrumb, project name, undo/redo, Save to device
  - scene, zoom, annotation and caption rail tools
  - floating glass panels, preview toolbar and transport
  - timeline with ruler, playhead, zoom, trim handles and lanes
- **Scene panel**
  - gradient and colour wallpaper gallery
  - image wallpaper import (PNG/JPEG/WebP)
  - padding, blur, shadow and radius sliders
  - remove-background switch
  - cursor and audio sections under Advanced
- **Frame**
  - aspect-ratio presets: Auto, 16:9, 9:16, 1:1, 4:3, 21:9
  - four-edge crop controls with reset
  - crop and ratio applied to preview and export
- **Cursor**
  - telemetry-driven preview with eight styles
  - size, click effects, scale-on-click and hide-when-idle
  - cursor burn-in for MP4 exports via generated ASS overlay
- **Zoom**
  - manual regions with scale and focus point
  - auto zoom from cursor click clusters
  - preview transform and export `zoompan` compositing
- **Annotations**
  - text, image, arrow and blur tools
  - draggable and resizable preview boxes
  - timing, font size/colour, background, alignment, bold/italic/underline
  - text annotations burn into the export
- **Captions**
  - add, edit and time captions
  - burned into MP4 exports
  - SRT and VTT sidecar export
- **Webcam**
  - camera capture from the HUD with a floating, independently draggable preview
  - editor PiP with size, position presets, mirror, mask shape and roundness
  - MP4 export overlay with the same mask
- **Audio**
  - volume, mute, fade-in and fade-out
  - applied to preview and exports
- **Projects**
  - autosave to `<recording>.recordly.json`
  - previous project kept as `.bak` and restored if the JSON is broken
  - local folders with create, delete, assignment and filtering
  - library cleanup for orphaned sidecars, reported in Settings
- **Preferences**
  - one typed store shared by the editor and HUD
  - light, dark and system themes with the reference appearance previews
  - device, quality, countdown and motion settings that persist
- **Assets**
  - the reference DM Sans and TikTok Sans fonts
  - the bundled wallpaper library, including video wallpapers
  - the reference cursor set, aspect-ratio artwork and onboarding demo
- **Export**
  - save dialog with format-aware names
  - MP4 (HD/FHD/QHD/4K) and GIF
  - 24/30/60 fps, scene compositing, padding and rounded corners
  - cursor, text, captions, zoom and crop
  - ffmpeg progress events, cancel and stderr diagnostics

## Backend commands

`list_recordings`, `delete_recording`, `reveal_recording`, `import_recording`,
`ensure_recording_thumbnail`, `import_wallpaper`, `save_webcam`,
`load_project`, `save_project`, `export_captions`, `export_recording`,
`cancel_export`.

## Known gaps

- Frame borders and decoration presets.
- Generated captions and caption/background presets.
- Multi-track audio and per-clip gain.
- Webcam capture needs validation on real hardware.
- Project relink/save-as.
- Timeline merge, reorder and multi-track clips.
- 14 locales and a full accessibility pass.
- The light theme uses the reference tokens but still needs a full visual
  audit of every panel.
- Packaged builds bundle ffmpeg/ffprobe from `resources/` when
  `npm run prepare:media` can find them; otherwise `PATH`/`RECORDLY_FFMPEG_PATH`
  is used.

## Next

1. Webcam recording/preview and editor controls.
2. Video wallpapers and frame borders.
3. Image/arrow/blur export compositing.
4. Generated captions and multi-track audio.
5. Project relink, save-as and library folders.
