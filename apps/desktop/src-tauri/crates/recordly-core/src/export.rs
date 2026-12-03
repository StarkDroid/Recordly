use serde::{Deserialize, Serialize};

use crate::error::{CoreError, CoreResult};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ExportFormat {
    Mp4,
    Gif,
    Webm,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum VideoCodec {
    H264,
    Hevc,
    Av1,
    Vp9,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportRequest {
    pub output_path: String,
    pub format: ExportFormat,
    pub codec: VideoCodec,
    pub width: u32,
    pub height: u32,
    pub fps: u32,
    pub include_audio: bool,
    pub include_captions: bool,
}

impl ExportRequest {
    pub fn validate(&self) -> CoreResult<()> {
        if self.output_path.is_empty() {
            return Err(CoreError::InvalidConfig("output path is required".into()));
        }
        if self.width == 0 || self.height == 0 {
            return Err(CoreError::InvalidConfig(
                "export dimensions must be non-zero".into(),
            ));
        }
        if !self.width.is_multiple_of(2) || !self.height.is_multiple_of(2) {
            return Err(CoreError::InvalidConfig(
                "export dimensions must be even for 4:2:0 encoders".into(),
            ));
        }
        if !(1..=240).contains(&self.fps) {
            return Err(CoreError::InvalidConfig(
                "fps must be between 1 and 240".into(),
            ));
        }
        Ok(())
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportProgress {
    pub stage: String,
    pub completed_frames: u64,
    pub total_frames: u64,
    pub fraction: f32,
}

pub trait ExportPipeline: Send {
    fn export(&mut self, request: &ExportRequest) -> CoreResult<()>;
    fn cancel(&mut self) -> CoreResult<()>;
}
