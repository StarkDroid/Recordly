use serde::{Deserialize, Serialize};

use crate::error::{CoreError, CoreResult};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum CursorEventKind {
    Move,
    Click,
    DoubleClick,
    RightClick,
    MiddleClick,
    MouseUp,
    Hide,
    Show,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CursorSample {
    pub time_ms: u64,
    /// Normalized horizontal position in the capture source.
    pub x: f64,
    /// Normalized vertical position in the capture source.
    pub y: f64,
    pub visible: bool,
    pub event: CursorEventKind,
    pub pressure: Option<f32>,
}

impl CursorSample {
    pub fn validate(&self) -> CoreResult<()> {
        if !(0.0..=1.0).contains(&self.x) || !(0.0..=1.0).contains(&self.y) {
            return Err(CoreError::InvalidConfig(
                "cursor coordinates must be normalized to 0..=1".into(),
            ));
        }
        if let Some(pressure) = self.pressure {
            if !(0.0..=1.0).contains(&pressure) {
                return Err(CoreError::InvalidConfig(
                    "cursor pressure must be between 0 and 1".into(),
                ));
            }
        }
        Ok(())
    }
}

pub trait CursorTelemetrySource: Send {
    fn start(&mut self) -> CoreResult<()>;
    fn stop(&mut self) -> CoreResult<()>;
}
