# Phase 2 - recording pipeline

Phase 2 turns the HUD into a real recorder. The first increment captures a
display or window with Windows Graphics Capture and writes an H.264 MP4.

## Delivered

- `windows-capture` 2.0 uses Windows Graphics Capture and Media Foundation on a
  dedicated capture thread.
- Displays and top-level windows are recorded as H.264 in an MP4 container at
  60 fps, 20 Mbps, with the cursor included and the capture border disabled.
  These are the reference native-capture values.
- The encoder is created from the first frame so its dimensions always match
  the selected source.
- Pause drops frames without stopping the session; stop finishes the encoder
  and writes a playable MP4.
- Recordings are written to `%USERPROFILE%\Videos\Recordly\Recordly_<unix>.mp4`.
- **System audio and microphone** are captured with WASAPI as 48 kHz, 16-bit,
  stereo WAV, mixed and muxed into AAC 192 kbps at the end of the recording.
- Audio is captured on separate threads so it never blocks the video encoder;
  `RECORDLY_FFMPEG_PATH` overrides the ffmpeg executable used for muxing.
- When no audio source is enabled, ffmpeg strips the encoder's empty AAC track.
- Cursor telemetry is sampled at 60 Hz to `Recordly_<unix>.cursor.json` with
  normalized positions and mouse-button state.
- A 480 px JPEG thumbnail is generated next to each completed recording.
- The HUD shows a finalizing state while the file is finished and muxed, and a
  dismissible error banner when recording fails.
- Stop saves the recording; the trash control stops and deletes it.
- The HUD hides itself from the capture with
  `SetWindowDisplayAffinity(WDA_EXCLUDEFROMCAPTURE)` while recording.
- The tray reflects the real recording state and stop-from-tray stops the
  native session.
- Source selection now carries `{ id, name }`, so the HUD starts the correct
  display or window.
- The HUD starts recording only after the countdown completes; cancelling the
  countdown clears the pending start and never marks the app as recording.
- `recordly://recording-finished` reports the saved path, error and duration.

## Verification

- An ignored Windows test records two seconds of the primary display and
  asserts a non-empty file.
- `ffprobe` confirms H.264, 1920x1080, 60 fps, ~1.7 s and ~1.1 MB.
- `cargo clippy --all-targets -- -D warnings` is clean.
- `npm run check` and `npm run verify` are clean.

## Next in Phase 2

- Thumbnail display in the library.
- Interruption recovery and the recording finalizing/error edge cases.
- Webcam capture and the detached preview.
- Bundle ffmpeg with the installer.
- Microphone device selection and audio level controls.
