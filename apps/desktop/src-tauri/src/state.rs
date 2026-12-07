use std::sync::atomic::{AtomicBool, AtomicU32};
use std::sync::{Arc, Mutex};

use serde::{Deserialize, Serialize};

/// Interactive rectangle reported by the HUD renderer, in logical CSS pixels
/// relative to the HUD window.
#[derive(Clone, Copy, Debug, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct HudRegion {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CaptureArea {
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecordingState {
    pub recording: bool,
    pub source_name: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SourceSelection {
    pub id: String,
    pub name: String,
}

#[derive(Default)]
pub struct AppState {
    pub recording: AtomicBool,
    pub source_name: Mutex<String>,
    pub selected_source: Mutex<Option<SourceSelection>>,
    pub hud_regions: Mutex<Vec<HudRegion>>,
    pub hud_interactive: AtomicBool,
    pub hud_hidden_by_user: AtomicBool,
    pub recorder: Mutex<Option<crate::recorder::RecorderControl>>,
    /// Microphone peak level, 0-100, updated by the WASAPI capture thread.
    pub audio_level: Arc<AtomicU32>,
    /// Microphone monitor used for the idle HUD level meter.
    pub microphone_monitor: Mutex<Option<crate::audio::Monitor>>,
}

impl AppState {
    pub fn recording_state(&self) -> RecordingState {
        RecordingState {
            recording: self.recording.load(std::sync::atomic::Ordering::SeqCst),
            source_name: self
                .source_name
                .lock()
                .map(|name| name.clone())
                .unwrap_or_default(),
        }
    }
}
