//! Cursor telemetry sidecar.
//!
//! Samples the global cursor at 60 Hz for the duration of a recording. Positions
//! are normalized against the captured display or window so the editor can
//! apply cursor styling and zoom effects without knowing the source geometry.

use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::thread::JoinHandle;
use std::time::{Duration, Instant};

use serde::Serialize;

#[derive(Clone, Copy, Debug)]
pub struct SourceBounds {
    pub x: i32,
    pub y: i32,
    pub width: i32,
    pub height: i32,
}

#[derive(Serialize)]
struct CursorSample {
    t: u64,
    x: f32,
    y: f32,
    buttons: u8,
}

#[derive(Serialize)]
struct CursorTrack {
    version: u8,
    source_id: String,
    width: u32,
    height: u32,
    samples: Vec<CursorSample>,
}

pub struct CursorCapture {
    path: PathBuf,
    handle: JoinHandle<()>,
}

impl CursorCapture {
    pub fn finish(self) -> Option<PathBuf> {
        let _ = self.handle.join();
        self.path.exists().then_some(self.path)
    }
}

pub fn start(
    source_id: String,
    bounds: SourceBounds,
    stop: Arc<AtomicBool>,
    video_path: &std::path::Path,
) -> CursorCapture {
    let path = video_path.with_extension("cursor.json");
    let thread_path = path.clone();
    let handle = std::thread::spawn(move || {
        if let Err(error) = record(source_id, bounds, stop, thread_path.clone()) {
            eprintln!("[cursor] telemetry failed: {error}");
            let _ = std::fs::remove_file(thread_path);
        }
    });
    CursorCapture { path, handle }
}

#[cfg(target_os = "windows")]
fn record(
    source_id: String,
    bounds: SourceBounds,
    stop: Arc<AtomicBool>,
    path: PathBuf,
) -> Result<(), Box<dyn std::error::Error>> {
    use windows::Win32::Foundation::POINT;
    use windows::Win32::UI::Input::KeyboardAndMouse::{
        GetAsyncKeyState, VK_LBUTTON, VK_MBUTTON, VK_RBUTTON,
    };
    use windows::Win32::UI::WindowsAndMessaging::GetCursorPos;

    let started = Instant::now();
    let mut samples = Vec::new();
    let width = bounds.width.max(1) as f32;
    let height = bounds.height.max(1) as f32;

    while !stop.load(Ordering::SeqCst) {
        let mut point = POINT::default();
        if unsafe { GetCursorPos(&mut point) }.is_ok() {
            let x = ((point.x - bounds.x) as f32 / width).clamp(0.0, 1.0);
            let y = ((point.y - bounds.y) as f32 / height).clamp(0.0, 1.0);
            let mut buttons = 0u8;
            unsafe {
                if GetAsyncKeyState(VK_LBUTTON.0 as i32) < 0 {
                    buttons |= 1;
                }
                if GetAsyncKeyState(VK_RBUTTON.0 as i32) < 0 {
                    buttons |= 2;
                }
                if GetAsyncKeyState(VK_MBUTTON.0 as i32) < 0 {
                    buttons |= 4;
                }
            }
            samples.push(CursorSample {
                t: started.elapsed().as_millis() as u64,
                x,
                y,
                buttons,
            });
        }
        std::thread::sleep(Duration::from_millis(16));
    }

    let track = CursorTrack {
        version: 1,
        source_id,
        width: bounds.width.max(1) as u32,
        height: bounds.height.max(1) as u32,
        samples,
    };
    std::fs::write(path, serde_json::to_vec(&track)?)?;
    Ok(())
}

#[cfg(not(target_os = "windows"))]
fn record(
    _source_id: String,
    _bounds: SourceBounds,
    _stop: Arc<AtomicBool>,
    _path: PathBuf,
) -> Result<(), Box<dyn std::error::Error>> {
    Err("Cursor telemetry is only available on Windows".into())
}

#[cfg(all(test, target_os = "windows"))]
mod tests {
    use super::*;

    #[test]
    #[ignore = "requires an interactive Windows desktop"]
    fn writes_cursor_samples() {
        let path = std::env::temp_dir().join("recordly-cursor-probe.mp4");
        let stop = Arc::new(AtomicBool::new(false));
        let capture = start(
            "screen:0".to_string(),
            SourceBounds {
                x: 0,
                y: 0,
                width: 1920,
                height: 1080,
            },
            stop.clone(),
            &path,
        );
        std::thread::sleep(Duration::from_millis(300));
        stop.store(true, Ordering::SeqCst);
        let cursor_path = capture.finish().expect("cursor sidecar");
        let contents = std::fs::read_to_string(&cursor_path).expect("read cursor sidecar");
        let json: serde_json::Value = serde_json::from_str(&contents).expect("valid cursor json");
        let samples = json["samples"].as_array().expect("samples");
        assert!(!samples.is_empty(), "cursor samples should be written");
        let _ = std::fs::remove_file(cursor_path);
    }
}
