//! Permission reporting.
//!
//! Windows grants screen capture, microphone and camera access to a packaged
//! desktop app, so the reference app reports those rows as allowed and skips
//! the onboarding window. macOS permission probes land with the macOS port.

use serde::Serialize;

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PermissionStatus {
    pub platform: &'static str,
    pub screen: &'static str,
    pub accessibility: &'static str,
    pub microphone: &'static str,
    pub camera: &'static str,
    pub onboarding_required: bool,
    pub can_request: bool,
}

pub fn status() -> PermissionStatus {
    #[cfg(target_os = "windows")]
    {
        PermissionStatus {
            platform: "win32",
            screen: "granted",
            accessibility: "granted",
            microphone: "granted",
            camera: "granted",
            onboarding_required: false,
            can_request: false,
        }
    }

    #[cfg(target_os = "macos")]
    {
        PermissionStatus {
            platform: "darwin",
            screen: "unknown",
            accessibility: "unknown",
            microphone: "unknown",
            camera: "unknown",
            onboarding_required: true,
            can_request: true,
        }
    }

    #[cfg(not(any(target_os = "windows", target_os = "macos")))]
    {
        PermissionStatus {
            platform: "linux",
            screen: "unknown",
            accessibility: "unknown",
            microphone: "unknown",
            camera: "unknown",
            onboarding_required: false,
            can_request: false,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[cfg(target_os = "windows")]
    #[test]
    fn windows_reports_permissions_as_allowed() {
        let status = status();
        assert_eq!(status.platform, "win32");
        assert_eq!(status.screen, "granted");
        assert_eq!(status.accessibility, "granted");
        assert!(!status.onboarding_required);
    }
}
