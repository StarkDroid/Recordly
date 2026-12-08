//! Bundled wallpaper library shipped as a Tauri resource.

use std::path::PathBuf;

use serde::Serialize;
use tauri::{AppHandle, Manager};

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BundledWallpaper {
    /// File name, for example `tahoe-light.jpg`.
    pub name: String,
    /// Absolute path usable by the webview asset protocol and ffmpeg.
    pub path: String,
    pub is_video: bool,
}

pub fn directory(app: &AppHandle) -> Option<PathBuf> {
    let root = app.path().resource_dir().ok()?;
    for candidate in [root.join("wallpapers"), root.join("resources").join("wallpapers")] {
        if candidate.is_dir() {
            return Some(candidate);
        }
    }
    Some(root.join("wallpapers"))
}

pub fn resource_root(app: &AppHandle) -> Option<String> {
    app.path()
        .resource_dir()
        .ok()
        .map(|directory| directory.to_string_lossy().to_string())
}

/// The current Windows desktop wallpaper, if the registry exposes a file path.
#[cfg(target_os = "windows")]
pub fn desktop() -> Option<String> {
    let output = std::process::Command::new("reg")
        .args([
            "query",
            r"HKCU\Control Panel\Desktop",
            "/v",
            "WallPaper",
        ])
        .output()
        .ok()?;
    if !output.status.success() {
        return None;
    }
    let text = String::from_utf8_lossy(&output.stdout);
    let path = text
        .lines()
        .find(|line| line.contains("WallPaper"))
        .and_then(|line| line.split("REG_SZ").nth(1))
        .map(str::trim)
        .filter(|value| !value.is_empty())?;
    let path = std::path::PathBuf::from(path);
    path.is_file().then(|| path.to_string_lossy().to_string())
}

#[cfg(not(target_os = "windows"))]
pub fn desktop() -> Option<String> {
    None
}

pub fn list(app: &AppHandle) -> Vec<BundledWallpaper> {
    let Some(directory) = directory(app) else {
        return Vec::new();
    };
    let Ok(entries) = std::fs::read_dir(directory) else {
        return Vec::new();
    };
    let mut items: Vec<BundledWallpaper> = entries
        .filter_map(Result::ok)
        .filter_map(|entry| {
            let path = entry.path();
            let name = path.file_name()?.to_string_lossy().to_string();
            let extension = path
                .extension()?
                .to_string_lossy()
                .to_ascii_lowercase();
            let is_video = matches!(
                extension.as_str(),
                "mp4" | "webm" | "mov" | "mkv" | "m4v" | "avi"
            );
            let is_image = matches!(
                extension.as_str(),
                "png" | "jpg" | "jpeg" | "webp" | "avif" | "gif"
            );
            if !is_video && !is_image {
                return None;
            }
            Some(BundledWallpaper {
                name,
                path: path.to_string_lossy().to_string(),
                is_video,
            })
        })
        .collect();
    items.sort_by(|left, right| left.name.cmp(&right.name));
    items
}
