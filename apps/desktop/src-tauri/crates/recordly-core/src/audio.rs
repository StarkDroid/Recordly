use serde::{Deserialize, Serialize};

use crate::error::{CoreError, CoreResult};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum AudioSourceKind {
    Microphone,
    System,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioDevice {
    pub id: String,
    pub name: String,
    pub kind: AudioSourceKind,
    pub is_default: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioConfig {
    pub microphone_id: Option<String>,
    pub system_id: Option<String>,
    pub sample_rate: u32,
    pub channels: u16,
    pub microphone_gain: f32,
    pub system_gain: f32,
}

impl Default for AudioConfig {
    fn default() -> Self {
        Self {
            microphone_id: None,
            system_id: None,
            sample_rate: 48_000,
            channels: 2,
            microphone_gain: 1.0,
            system_gain: 1.0,
        }
    }
}

impl AudioConfig {
    pub fn validate(&self) -> CoreResult<()> {
        if self.sample_rate < 8_000 || self.sample_rate > 192_000 {
            return Err(CoreError::InvalidConfig(
                "sample rate must be between 8 kHz and 192 kHz".into(),
            ));
        }
        if self.channels == 0 || self.channels > 8 {
            return Err(CoreError::InvalidConfig(
                "channel count must be between 1 and 8".into(),
            ));
        }
        if self.microphone_id.is_none() && self.system_id.is_none() {
            return Err(CoreError::InvalidConfig(
                "at least one audio source is required".into(),
            ));
        }
        Ok(())
    }
}

pub trait AudioCapture: Send {
    fn start(&mut self, config: &AudioConfig) -> CoreResult<()>;
    fn stop(&mut self) -> CoreResult<()>;
}
