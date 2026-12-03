//! Platform-neutral contracts for the Recordly media core.
//!
//! Phase 0 intentionally ships the type surface and lifecycle contracts only.
//! Windows capture, audio routing, cursor telemetry and export backends are
//! implemented behind these traits in later phases so the renderer never talks
//! to a platform API directly.

pub mod audio;
pub mod capture;
pub mod cursor;
pub mod error;
pub mod export;
pub mod timeline;

pub use error::{CoreError, CoreResult};

/// Version of the media-core contract crate.
pub const CORE_VERSION: &str = env!("CARGO_PKG_VERSION");

/// Capabilities the current build can advertise to the renderer.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct CoreCapabilities {
    pub capture: bool,
    pub audio: bool,
    pub cursor: bool,
    pub export: bool,
}

pub fn capabilities() -> CoreCapabilities {
    CoreCapabilities::default()
}
