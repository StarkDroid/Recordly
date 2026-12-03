//! Recording library commands for the editor home screen.

use std::path::{Path, PathBuf};

use serde::Serialize;

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecordingEntry {
    pub path: String,
    pub name: String,
    pub thumbnail: Option<String>,
    pub cursor: Option<String>,
    pub created_at_ms: u64,
    pub size_bytes: u64,
}

fn recordings_dir() -> PathBuf {
    std::env::var_os("USERPROFILE")
        .map(PathBuf::from)
        .unwrap_or_else(std::env::temp_dir)
        .join("Videos")
        .join("Recordly")
}

pub fn list() -> Vec<RecordingEntry> {
    let directory = recordings_dir();
    let Ok(entries) = std::fs::read_dir(&directory) else {
        return Vec::new();
    };

    let mut recordings = Vec::new();
    for entry in entries.flatten() {
        let path = entry.path();
        if path.extension().and_then(|value| value.to_str()) != Some("mp4") {
            continue;
        }
        let Some(name) = path.file_stem().and_then(|value| value.to_str()) else {
            continue;
        };
        if name.ends_with(".muxed") || name.ends_with(".video-only") {
            continue;
        }
        let Ok(metadata) = entry.metadata() else {
            continue;
        };
        if !metadata.is_file() {
            continue;
        }
        let thumbnail = sidecar(&path, "jpg");
        let cursor = sidecar(&path, "cursor.json");
        let name = path
            .file_stem()
            .and_then(|value| value.to_str())
            .unwrap_or("Recording")
            .to_string();
        let created_at_ms = metadata
            .modified()
            .ok()
            .and_then(|time| time.duration_since(std::time::UNIX_EPOCH).ok())
            .map(|duration| duration.as_millis() as u64)
            .unwrap_or_default();
        recordings.push(RecordingEntry {
            path: path.to_string_lossy().to_string(),
            name,
            thumbnail: thumbnail.map(|path| path.to_string_lossy().to_string()),
            cursor: cursor.map(|path| path.to_string_lossy().to_string()),
            created_at_ms,
            size_bytes: metadata.len(),
        });
    }

    recordings.sort_by_key(|entry| std::cmp::Reverse(entry.created_at_ms));
    recordings
}

fn sidecar(video: &Path, extension: &str) -> Option<PathBuf> {
    let path = video.with_extension(extension);
    path.exists().then_some(path)
}

fn validate(path: &str) -> Result<PathBuf, String> {
    let requested = PathBuf::from(path);
    let directory = recordings_dir();
    let canonical_directory = directory
        .canonicalize()
        .map_err(|error| error.to_string())?;
    let canonical = requested
        .canonicalize()
        .map_err(|_| "Recording is not available".to_string())?;
    if !canonical.starts_with(&canonical_directory) {
        return Err("Recording is outside the Recordly library".to_string());
    }
    Ok(canonical)
}

pub fn delete(path: &str) -> Result<(), String> {
    let video = validate(path)?;
    let sidecars = [
        video.with_extension("jpg"),
        video.with_extension("cursor.json"),
        video.with_extension("video-only.mp4"),
        video.with_extension("muxed.mp4"),
    ];
    std::fs::remove_file(&video).map_err(|error| error.to_string())?;
    for sidecar in sidecars {
        let _ = std::fs::remove_file(sidecar);
    }
    Ok(())
}

pub fn reveal(path: &str) -> Result<(), String> {
    let video = validate(path)?;
    std::process::Command::new("explorer")
        .arg(format!("/select,{}", video.display()))
        .spawn()
        .map_err(|error| error.to_string())?;
    Ok(())
}
