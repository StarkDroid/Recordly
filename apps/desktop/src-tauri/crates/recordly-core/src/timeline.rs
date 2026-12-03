use serde::{Deserialize, Serialize};

use crate::error::{CoreError, CoreResult};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TimelineRange {
    pub start_ms: u64,
    pub end_ms: u64,
}

impl TimelineRange {
    pub fn new(start_ms: u64, end_ms: u64) -> CoreResult<Self> {
        let range = Self { start_ms, end_ms };
        range.validate()?;
        Ok(range)
    }

    pub fn validate(&self) -> CoreResult<()> {
        if self.end_ms <= self.start_ms {
            return Err(CoreError::InvalidConfig(
                "timeline range end must be after start".into(),
            ));
        }
        Ok(())
    }

    pub fn duration_ms(&self) -> u64 {
        self.end_ms.saturating_sub(self.start_ms)
    }

    pub fn clamp(&self, time_ms: u64) -> u64 {
        time_ms.clamp(self.start_ms, self.end_ms)
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TimelineClip {
    pub id: String,
    pub range: TimelineRange,
    pub speed: f32,
}

impl TimelineClip {
    pub fn validate(&self) -> CoreResult<()> {
        if self.id.is_empty() {
            return Err(CoreError::InvalidConfig("clip id is required".into()));
        }
        if !(0.1..=8.0).contains(&self.speed) {
            return Err(CoreError::InvalidConfig(
                "clip speed must be between 0.1 and 8".into(),
            ));
        }
        self.range.validate()
    }

    pub fn output_duration_ms(&self) -> u64 {
        (self.range.duration_ms() as f64 / self.speed as f64).round() as u64
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn range_rejects_empty_or_reversed_ranges() {
        assert!(TimelineRange::new(100, 100).is_err());
        assert!(TimelineRange::new(200, 100).is_err());
    }

    #[test]
    fn range_clamps_within_bounds() {
        let range = TimelineRange::new(1_000, 2_000).unwrap();
        assert_eq!(range.duration_ms(), 1_000);
        assert_eq!(range.clamp(500), 1_000);
        assert_eq!(range.clamp(1_500), 1_500);
        assert_eq!(range.clamp(9_000), 2_000);
    }

    #[test]
    fn clip_accounts_for_speed() {
        let clip = TimelineClip {
            id: "clip-1".into(),
            range: TimelineRange::new(0, 4_000).unwrap(),
            speed: 2.0,
        };
        clip.validate().unwrap();
        assert_eq!(clip.output_duration_ms(), 2_000);
    }
}
