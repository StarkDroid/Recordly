//! Media files shipped as Tauri resources instead of web assets.

use serde::Serialize;
use tauri::{AppHandle, Manager};

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OnboardingMedia {
    pub demo: Option<String>,
    pub soundtrack: Option<String>,
}

fn resource(app: &AppHandle, name: &str) -> Option<String> {
    let directory = app.path().resource_dir().ok()?.join("auth");
    let path = directory.join(name);
    path.is_file()
        .then(|| path.to_string_lossy().to_string())
}

pub fn onboarding(app: &AppHandle) -> OnboardingMedia {
    OnboardingMedia {
        demo: resource(app, "recordly-demo.mp4"),
        soundtrack: resource(app, "recordly-soundtrack.mp4"),
    }
}
