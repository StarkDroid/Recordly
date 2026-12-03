use serde::{Deserialize, Serialize};

use crate::error::{CoreError, CoreResult};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum CaptureSourceKind {
    Display,
    Window,
    Region,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CaptureSource {
    pub id: String,
    pub name: String,
    pub kind: CaptureSourceKind,
    pub width: u32,
    pub height: u32,
    pub scale_factor: f64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum CaptureBackend {
    /// Windows Graphics Capture (WGC).
    WindowsGraphicsCapture,
    /// Desktop Duplication API fallback.
    DesktopDuplication,
    /// A pre-recorded media file imported into the editor.
    Import,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CaptureConfig {
    pub source_id: String,
    pub backend: CaptureBackend,
    pub fps: u32,
    pub width: u32,
    pub height: u32,
    pub include_cursor: bool,
}

impl CaptureConfig {
    pub fn validate(&self) -> CoreResult<()> {
        if self.source_id.is_empty() {
            return Err(CoreError::InvalidConfig("source id is required".into()));
        }
        if !(1..=240).contains(&self.fps) {
            return Err(CoreError::InvalidConfig(
                "fps must be between 1 and 240".into(),
            ));
        }
        if self.width == 0 || self.height == 0 {
            return Err(CoreError::InvalidConfig(
                "capture dimensions must be non-zero".into(),
            ));
        }
        Ok(())
    }
}

pub trait ScreenCapture: Send {
    fn start(&mut self, config: &CaptureConfig) -> CoreResult<()>;
    fn stop(&mut self) -> CoreResult<()>;
}
