//! Windows recording session built on Windows Graphics Capture.
//!
//! The capture helper owns the encoder on its own thread. The Tauri commands
//! only start, pause and stop the session; progress stays in the HUD.

use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager, State};

use crate::audio::{self, AudioOptions};
use crate::cursor::{self, SourceBounds};
use crate::state::AppState;

#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VideoOptions {
    #[serde(default = "default_frame_rate")]
    pub frame_rate: u32,
    #[serde(default = "default_bitrate")]
    pub bitrate: u32,
    #[serde(default = "default_true")]
    pub capture_cursor: bool,
    #[serde(default = "default_true")]
    pub exclude_hud: bool,
}

fn default_frame_rate() -> u32 {
    60
}

fn default_bitrate() -> u32 {
    20_000_000
}

fn default_true() -> bool {
    true
}

impl Default for VideoOptions {
    fn default() -> Self {
        Self {
            frame_rate: default_frame_rate(),
            bitrate: default_bitrate(),
            capture_cursor: true,
            exclude_hud: true,
        }
    }
}

#[derive(Clone)]
pub struct RecorderControl {
    pub stop: Arc<AtomicBool>,
    pub paused: Arc<AtomicBool>,
    pub discard: Arc<AtomicBool>,
    pub path: PathBuf,
    pub source_id: String,
    pub source_name: String,
    pub started: Instant,
    pub video: VideoOptions,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecordingInfo {
    pub path: String,
    pub source_id: String,
    pub source_name: String,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecordingFinished {
    pub path: Option<String>,
    pub error: Option<String>,
    pub duration_ms: u64,
    pub cursor_path: Option<String>,
    pub thumbnail_path: Option<String>,
}

pub fn start(
    app: &AppHandle,
    state: &State<'_, AppState>,
    source_id: String,
    source_name: Option<String>,
    audio_options: AudioOptions,
    video_options: VideoOptions,
) -> Result<RecordingInfo, String> {
    if state
        .recorder
        .lock()
        .map(|recorder| recorder.is_some())
        .unwrap_or(false)
    {
        return Err("A recording is already running".to_string());
    }

    let path = output_path();
    let control = RecorderControl {
        stop: Arc::new(AtomicBool::new(false)),
        paused: Arc::new(AtomicBool::new(false)),
        discard: Arc::new(AtomicBool::new(false)),
        path: path.clone(),
        source_id: source_id.clone(),
        source_name: source_name.clone().unwrap_or_else(|| "Display".to_string()),
        started: Instant::now(),
        video: video_options,
    };
    let audio_capture = audio::start(
        audio_options,
        control.stop.clone(),
        state.audio_level.clone(),
    );
    let cursor_capture = if control.video.capture_cursor {
        source_bounds(app, &source_id)
            .map(|bounds| cursor::start(source_id.clone(), bounds, control.stop.clone(), &path))
    } else {
        None
    };

    if let Ok(mut recorder) = state.recorder.lock() {
        *recorder = Some(control.clone());
    }

    crate::tray::set_recording(app, true, source_name.clone());
    if control.video.exclude_hud {
        set_hud_capture_exclusion(app, true);
    }

    let info = RecordingInfo {
        path: path.to_string_lossy().to_string(),
        source_id: source_id.clone(),
        source_name: control.source_name.clone(),
    };

    let handle = app.clone();
    let thread_control = control.clone();
    std::thread::spawn(move || {
        let result = run_capture(&thread_control);
        let audio_files = audio_capture
            .map(|capture| capture.finish())
            .unwrap_or_default();
        if result.is_ok() && !audio_files.is_empty() {
            if let Err(error) = mux_audio(&thread_control.path, &audio_files) {
                eprintln!("[audio] Could not mux audio: {error}");
            }
        } else if result.is_ok() {
            if let Err(error) = strip_audio(&thread_control.path) {
                eprintln!("[audio] Could not strip the empty audio track: {error}");
            }
        }
        let audio_directory = audio_files
            .first()
            .and_then(|file| file.parent())
            .map(|path| path.to_path_buf());
        for file in &audio_files {
            let _ = std::fs::remove_file(file);
        }
        if let Some(directory) = audio_directory {
            let _ = std::fs::remove_dir(directory);
        }
        let cursor_path = cursor_capture.and_then(|capture| capture.finish());
        let thumbnail_path = if result.is_ok() {
            thumbnail(&thread_control.path)
        } else {
            None
        };
        let discarded = thread_control.discard.load(Ordering::SeqCst);
        if discarded {
            let _ = std::fs::remove_file(&thread_control.path);
            if let Some(path) = &cursor_path {
                let _ = std::fs::remove_file(path);
            }
            if let Some(path) = &thumbnail_path {
                let _ = std::fs::remove_file(path);
            }
        }
        if let Some(parent) = thread_control.path.parent() {
            if let Ok(mut entries) = std::fs::read_dir(parent) {
                if entries.next().is_none() && parent.file_name().is_some() {
                    let _ = std::fs::remove_dir(parent);
                }
            }
        }
        let duration_ms = thread_control.started.elapsed().as_millis() as u64;
        set_hud_capture_exclusion(&handle, false);
        if let Some(state) = handle.try_state::<AppState>() {
            if let Ok(mut recorder) = state.recorder.lock() {
                *recorder = None;
            }
            state.recording.store(false, Ordering::SeqCst);
        }
        crate::tray::set_recording(&handle, false, None);

        let payload = match &result {
            Ok(()) if discarded => RecordingFinished {
                path: None,
                error: None,
                duration_ms,
                cursor_path: None,
                thumbnail_path: None,
            },
            Ok(()) => RecordingFinished {
                path: Some(thread_control.path.to_string_lossy().to_string()),
                error: None,
                duration_ms,
                cursor_path: cursor_path.map(|path| path.to_string_lossy().to_string()),
                thumbnail_path: thumbnail_path.map(|path| path.to_string_lossy().to_string()),
            },
            Err(error) => RecordingFinished {
                path: None,
                error: Some(error.clone()),
                duration_ms,
                cursor_path: None,
                thumbnail_path: None,
            },
        };
        let _ = handle.emit("recordly://recording-finished", payload);
    });

    Ok(info)
}

pub fn stop(state: &State<'_, AppState>, discard: bool) -> Result<(), String> {
    let recorder = state
        .recorder
        .lock()
        .map_err(|_| "Recording state is unavailable".to_string())?;
    let Some(control) = recorder.as_ref() else {
        return Err("No recording is running".to_string());
    };
    if discard {
        control.discard.store(true, Ordering::SeqCst);
    }
    control.stop.store(true, Ordering::SeqCst);
    Ok(())
}

pub fn set_paused(state: &State<'_, AppState>, paused: bool) -> Result<(), String> {
    let recorder = state
        .recorder
        .lock()
        .map_err(|_| "Recording state is unavailable".to_string())?;
    let Some(control) = recorder.as_ref() else {
        return Err("No recording is running".to_string());
    };
    control.paused.store(paused, Ordering::SeqCst);
    Ok(())
}

fn output_path() -> PathBuf {
    let base = std::env::var_os("USERPROFILE")
        .map(PathBuf::from)
        .unwrap_or_else(std::env::temp_dir)
        .join("Videos")
        .join("Recordly");
    let _ = std::fs::create_dir_all(&base);

    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs();
    base.join(format!("Recordly_{now}.mp4"))
}

#[cfg(target_os = "windows")]
fn run_capture(control: &RecorderControl) -> Result<(), String> {
    use windows_capture::capture::GraphicsCaptureApiHandler;
    use windows_capture::settings::{
        ColorFormat, CursorCaptureSettings, DirtyRegionSettings, DrawBorderSettings,
        MinimumUpdateIntervalSettings, SecondaryWindowSettings, Settings,
    };

    let flags = CaptureFlags {
        stop: control.stop.clone(),
        paused: control.paused.clone(),
        path: control.path.clone(),
        video: control.video,
    };
    let cursor_settings = if control.video.capture_cursor {
        CursorCaptureSettings::WithCursor
    } else {
        CursorCaptureSettings::WithoutCursor
    };

    if let Some(index) = control.source_id.strip_prefix("screen:") {
        use windows_capture::monitor::Monitor;
        let index = index
            .parse::<usize>()
            .map_err(|_| "Invalid display id".to_string())?;
        let monitor = if index == 0 {
            Monitor::primary().map_err(|error| error.to_string())?
        } else {
            Monitor::from_index(index + 1).map_err(|error| error.to_string())?
        };
        let settings = Settings::new(
            monitor,
            cursor_settings,
            DrawBorderSettings::WithoutBorder,
            SecondaryWindowSettings::Include,
            MinimumUpdateIntervalSettings::Custom(Duration::from_millis(16)),
            DirtyRegionSettings::Default,
            ColorFormat::Bgra8,
            flags,
        );
        Capture::start(settings).map_err(|error| error.to_string())
    } else if let Some(hwnd) = control.source_id.strip_prefix("window:") {
        use windows_capture::window::Window;
        let hwnd = usize::from_str_radix(hwnd, 16).map_err(|_| "Invalid window id".to_string())?;
        let window = Window::from_raw_hwnd(hwnd as *mut std::ffi::c_void);
        if !window.is_valid() {
            return Err("The selected window is no longer available".to_string());
        }
        let settings = Settings::new(
            window,
            cursor_settings,
            DrawBorderSettings::WithoutBorder,
            SecondaryWindowSettings::Include,
            MinimumUpdateIntervalSettings::Custom(Duration::from_millis(16)),
            DirtyRegionSettings::Default,
            ColorFormat::Bgra8,
            flags,
        );
        Capture::start(settings).map_err(|error| error.to_string())
    } else {
        Err("Unsupported recording source".to_string())
    }
}

#[cfg(not(target_os = "windows"))]
fn run_capture(_control: &RecorderControl) -> Result<(), String> {
    Err("Screen recording is only available on Windows".to_string())
}

#[cfg(target_os = "windows")]
struct CaptureFlags {
    stop: Arc<AtomicBool>,
    paused: Arc<AtomicBool>,
    path: PathBuf,
    video: VideoOptions,
}

#[cfg(target_os = "windows")]
struct Capture {
    encoder: Option<windows_capture::encoder::VideoEncoder>,
    stop: Arc<AtomicBool>,
    paused: Arc<AtomicBool>,
    path: PathBuf,
    video: VideoOptions,
}

#[cfg(target_os = "windows")]
impl windows_capture::capture::GraphicsCaptureApiHandler for Capture {
    type Flags = CaptureFlags;
    type Error = Box<dyn std::error::Error + Send + Sync>;

    fn new(ctx: windows_capture::capture::Context<Self::Flags>) -> Result<Self, Self::Error> {
        Ok(Self {
            encoder: None,
            stop: ctx.flags.stop,
            paused: ctx.flags.paused,
            path: ctx.flags.path,
            video: ctx.flags.video,
        })
    }

    fn on_frame_arrived(
        &mut self,
        frame: &mut windows_capture::frame::Frame,
        capture_control: windows_capture::graphics_capture_api::InternalCaptureControl,
    ) -> Result<(), Self::Error> {
        if self.stop.load(Ordering::SeqCst) {
            if let Some(encoder) = self.encoder.take() {
                let _ = encoder.finish();
            }
            capture_control.stop();
            return Ok(());
        }
        if self.paused.load(Ordering::SeqCst) {
            return Ok(());
        }
        if self.encoder.is_none() {
            self.encoder = Some(windows_capture::encoder::VideoEncoder::new(
                windows_capture::encoder::VideoSettingsBuilder::new(frame.width(), frame.height())
                    .sub_type(windows_capture::encoder::VideoSettingsSubType::H264)
                    .frame_rate(self.video.frame_rate)
                    .bitrate(self.video.bitrate),
                windows_capture::encoder::AudioSettingsBuilder::default().disabled(true),
                windows_capture::encoder::ContainerSettingsBuilder::default(),
                &self.path,
            )?);
        }
        if let Some(encoder) = self.encoder.as_mut() {
            encoder.send_frame(frame)?;
        }
        Ok(())
    }

    fn on_closed(&mut self) -> Result<(), Self::Error> {
        if let Some(encoder) = self.encoder.take() {
            let _ = encoder.finish();
        }
        Ok(())
    }
}

#[cfg(target_os = "windows")]
impl Drop for Capture {
    fn drop(&mut self) {
        if let Some(encoder) = self.encoder.take() {
            let _ = encoder.finish();
        }
    }
}

#[cfg(target_os = "windows")]
fn set_hud_capture_exclusion(app: &AppHandle, excluded: bool) {
    use windows::Win32::UI::WindowsAndMessaging::{
        SetWindowDisplayAffinity, WDA_EXCLUDEFROMCAPTURE, WDA_NONE,
    };

    if let Some(hud) = app.get_webview_window(crate::window_manager::WindowKind::HudOverlay.label())
    {
        if let Ok(hwnd) = hud.hwnd() {
            let affinity = if excluded {
                WDA_EXCLUDEFROMCAPTURE
            } else {
                WDA_NONE
            };
            unsafe {
                let _ = SetWindowDisplayAffinity(hwnd, affinity);
            }
        }
    }
}

#[cfg(not(target_os = "windows"))]
fn set_hud_capture_exclusion(_app: &AppHandle, _excluded: bool) {}

#[cfg(target_os = "windows")]
fn mux_audio(video: &std::path::Path, files: &[PathBuf]) -> Result<(), String> {
    use std::process::Command;

    let ffmpeg = crate::media_tools::ffmpeg();
    let output = video.with_extension("muxed.mp4");
    let mut command = Command::new(ffmpeg);
    command.arg("-y").arg("-nostdin").arg("-i").arg(video);
    for file in files {
        command.arg("-i").arg(file);
    }
    if files.len() == 1 {
        command.args(["-map", "0:v:0", "-map", "1:a:0"]);
    } else {
        command.args([
            "-filter_complex",
            "[1:a][2:a]amix=inputs=2:duration=longest:normalize=0[a]",
            "-map",
            "0:v:0",
            "-map",
            "[a]",
        ]);
    }
    command
        .args(["-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-shortest"])
        .arg(&output);

    let status = command
        .status()
        .map_err(|error| format!("Could not run ffmpeg: {error}"))?;
    if !status.success() {
        let _ = std::fs::remove_file(&output);
        return Err(format!("ffmpeg exited with {status}"));
    }
    std::fs::copy(&output, video).map_err(|error| error.to_string())?;
    let _ = std::fs::remove_file(output);
    Ok(())
}

#[cfg(not(target_os = "windows"))]
fn mux_audio(_video: &std::path::Path, _files: &[PathBuf]) -> Result<(), String> {
    Err("Audio muxing is only available on Windows".to_string())
}

#[cfg(target_os = "windows")]
fn strip_audio(video: &std::path::Path) -> Result<(), String> {
    use std::process::Command;

    let ffmpeg = crate::media_tools::ffmpeg();
    let output = video.with_extension("video-only.mp4");
    let status = Command::new(ffmpeg)
        .arg("-y")
        .arg("-nostdin")
        .arg("-i")
        .arg(video)
        .args(["-map", "0:v:0", "-c", "copy", "-an"])
        .arg(&output)
        .status()
        .map_err(|error| format!("Could not run ffmpeg: {error}"))?;
    if !status.success() {
        let _ = std::fs::remove_file(&output);
        return Err(format!("ffmpeg exited with {status}"));
    }
    std::fs::copy(&output, video).map_err(|error| error.to_string())?;
    let _ = std::fs::remove_file(output);
    Ok(())
}

#[cfg(not(target_os = "windows"))]
fn strip_audio(_video: &std::path::Path) -> Result<(), String> {
    Ok(())
}

#[cfg(target_os = "windows")]
fn source_bounds(app: &AppHandle, source_id: &str) -> Option<SourceBounds> {
    if let Some(index) = source_id.strip_prefix("screen:") {
        let index = index.parse::<usize>().ok()?;
        let monitors = app.available_monitors().ok()?;
        let monitor = monitors.get(index)?;
        let position = monitor.position();
        let size = monitor.size();
        return Some(SourceBounds {
            x: position.x,
            y: position.y,
            width: size.width as i32,
            height: size.height as i32,
        });
    }
    if let Some(hwnd) = source_id.strip_prefix("window:") {
        use windows::Win32::Foundation::RECT;
        use windows::Win32::UI::WindowsAndMessaging::GetWindowRect;

        let hwnd = usize::from_str_radix(hwnd, 16).ok()?;
        let mut rect = RECT::default();
        unsafe {
            GetWindowRect(
                windows::Win32::Foundation::HWND(hwnd as *mut std::ffi::c_void),
                &mut rect,
            )
            .ok()?;
        }
        return Some(SourceBounds {
            x: rect.left,
            y: rect.top,
            width: rect.right - rect.left,
            height: rect.bottom - rect.top,
        });
    }
    None
}

#[cfg(not(target_os = "windows"))]
fn source_bounds(_app: &AppHandle, _source_id: &str) -> Option<SourceBounds> {
    None
}

#[cfg(target_os = "windows")]
fn thumbnail(video: &std::path::Path) -> Option<PathBuf> {
    use std::process::Command;

    let ffmpeg = crate::media_tools::ffmpeg();
    let output = video.with_extension("jpg");
    let status = Command::new(ffmpeg)
        .args(["-y", "-nostdin", "-ss", "0.5", "-i"])
        .arg(video)
        .args(["-frames:v", "1", "-vf", "scale=480:-1", "-q:v", "3"])
        .arg(&output)
        .status()
        .ok()?;
    status.success().then_some(output)
}

#[cfg(not(target_os = "windows"))]
fn thumbnail(_video: &std::path::Path) -> Option<PathBuf> {
    None
}

#[cfg(all(test, target_os = "windows"))]
mod tests {
    use super::*;

    #[test]
    #[ignore = "requires an interactive Windows desktop"]
    fn records_a_short_screen_clip() {
        let path = std::env::temp_dir().join("recordly-recorder-probe.mp4");
        let _ = std::fs::remove_file(&path);
        let control = RecorderControl {
            stop: Arc::new(AtomicBool::new(false)),
            paused: Arc::new(AtomicBool::new(false)),
            discard: Arc::new(AtomicBool::new(false)),
            path: path.clone(),
            source_id: "screen:0".to_string(),
            source_name: "Built-in Display".to_string(),
            started: Instant::now(),
            video: VideoOptions::default(),
        };
        let stop = control.stop.clone();
        std::thread::spawn(move || {
            std::thread::sleep(Duration::from_secs(2));
            stop.store(true, Ordering::SeqCst);
        });
        run_capture(&control).expect("capture should stop cleanly");
        let size = std::fs::metadata(&path).map(|meta| meta.len()).unwrap_or(0);
        assert!(
            size > 10_000,
            "recording file was not written: {size} bytes"
        );
        if std::env::var_os("RECORDLY_KEEP_PROBE").is_none() {
            let _ = std::fs::remove_file(path);
        }
    }

    #[test]
    #[ignore = "requires an interactive Windows desktop"]
    fn records_a_short_screen_clip_with_system_audio() {
        let path = std::env::temp_dir().join("recordly-recorder-audio-probe.mp4");
        let _ = std::fs::remove_file(&path);
        let control = RecorderControl {
            stop: Arc::new(AtomicBool::new(false)),
            paused: Arc::new(AtomicBool::new(false)),
            discard: Arc::new(AtomicBool::new(false)),
            path: path.clone(),
            source_id: "screen:0".to_string(),
            source_name: "Built-in Display".to_string(),
            started: Instant::now(),
            video: VideoOptions::default(),
        };
        let audio = audio::start(
            AudioOptions {
                microphone: false,
                system_audio: true,
                microphone_name: None,
            },
            control.stop.clone(),
            Arc::new(std::sync::atomic::AtomicU32::new(0)),
        )
        .expect("system audio queues");
        let stop = control.stop.clone();
        std::thread::spawn(move || {
            std::thread::sleep(Duration::from_secs(2));
            stop.store(true, Ordering::SeqCst);
        });
        run_capture(&control).expect("capture should stop cleanly");
        let files = audio.finish();
        assert!(!files.is_empty(), "no audio file was written");
        mux_audio(&path, &files).expect("audio should mux");
        let size = std::fs::metadata(&path).map(|meta| meta.len()).unwrap_or(0);
        assert!(
            size > 10_000,
            "recording file was not written: {size} bytes"
        );
        for file in &files {
            let _ = std::fs::remove_file(file);
        }
        if std::env::var_os("RECORDLY_KEEP_PROBE").is_none() {
            let _ = std::fs::remove_file(path);
        }
    }
}
