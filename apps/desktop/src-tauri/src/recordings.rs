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
    pub webcam: Option<String>,
    pub created_at_ms: u64,
    pub size_bytes: u64,
}

fn settings_file() -> PathBuf {
    std::env::var_os("APPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(std::env::temp_dir)
        .join("Recordly")
        .join("recordings-dir.txt")
}

fn recordings_dir() -> PathBuf {
    if let Some(value) = std::env::var_os("RECORDLY_RECORDINGS_DIR") {
        return PathBuf::from(value);
    }
    if let Ok(value) = std::fs::read_to_string(settings_file()) {
        let trimmed = value.trim();
        if !trimmed.is_empty() {
            return PathBuf::from(trimmed);
        }
    }
    std::env::var_os("USERPROFILE")
        .map(PathBuf::from)
        .unwrap_or_else(std::env::temp_dir)
        .join("Videos")
        .join("Recordly")
}

pub fn current_directory() -> String {
    recordings_dir().to_string_lossy().to_string()
}

/// Moves future recordings to `path`. Existing files stay where they are.
pub fn set_directory(path: &str) -> Result<String, String> {
    let target = PathBuf::from(path);
    if target.as_os_str().is_empty() {
        return Err("Choose a folder for recordings".to_string());
    }
    std::fs::create_dir_all(&target).map_err(|error| error.to_string())?;
    if let Some(parent) = settings_file().parent() {
        std::fs::create_dir_all(parent).map_err(|error| error.to_string())?;
    }
    std::fs::write(settings_file(), target.to_string_lossy().as_bytes())
        .map_err(|error| error.to_string())?;
    Ok(target.to_string_lossy().to_string())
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
        let webcam = webcam_sidecar(&path);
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
            webcam: webcam.map(|path| path.to_string_lossy().to_string()),
            created_at_ms,
            size_bytes: metadata.len(),
        });
    }

    recordings.sort_by_key(|entry| std::cmp::Reverse(entry.created_at_ms));
    recordings
}

fn webcam_sidecar(video: &Path) -> Option<PathBuf> {
    sidecar(video, "webcam.webm").or_else(|| sidecar(video, "webcam.mp4"))
}

/// Copies a webcam video (WebM or MP4) beside the recording it belongs to.
pub fn import_webcam(video_path: &str, source: &str) -> Result<String, String> {
    let video = validate(video_path)?;
    let source_path = PathBuf::from(source);
    let extension = source_path
        .extension()
        .and_then(|value| value.to_str())
        .map(|value| value.to_ascii_lowercase())
        .unwrap_or_default();
    if !matches!(extension.as_str(), "webm" | "mp4" | "mov" | "m4v") {
        return Err("Webcam footage must be WebM or MP4".to_string());
    }
    if !source_path.is_file() {
        return Err("The selected webcam video is not available".to_string());
    }
    let target = video.with_extension(format!("webcam.{extension}"));
    std::fs::copy(&source_path, &target).map_err(|error| error.to_string())?;
    Ok(target.to_string_lossy().to_string())
}

fn sidecar(video: &Path, extension: &str) -> Option<PathBuf> {
    let path = video.with_extension(extension);
    path.exists().then_some(path)
}

/// File-name suffixes that belong to a recording.
const SIDECAR_SUFFIXES: [&str; 9] = [
    ".recordly.json",
    ".recordly.json.bak",
    ".cursor.json",
    ".webcam.webm",
    ".video-only.mp4",
    ".muxed.mp4",
    ".srt",
    ".vtt",
    ".jpg",
];

#[derive(Clone, Debug, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LibraryHealth {
    /// Sidecar files whose recording no longer exists.
    pub orphaned_sidecars: Vec<String>,
    /// Total size of the orphaned files in bytes.
    pub orphaned_bytes: u64,
    /// Recordings that exist but have no saved project yet.
    pub unsaved_projects: u32,
}

fn sidecar_owner(file_name: &str) -> Option<String> {
    SIDECAR_SUFFIXES
        .iter()
        .find(|suffix| file_name.ends_with(**suffix))
        .map(|suffix| file_name[..file_name.len() - suffix.len()].to_string())
}

/// Lists sidecars whose recording is gone. Never deletes anything by itself.
pub fn health() -> LibraryHealth {
    let directory = recordings_dir();
    let Ok(entries) = std::fs::read_dir(&directory) else {
        return LibraryHealth::default();
    };
    let mut health = LibraryHealth::default();
    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let Some(file_name) = path.file_name().and_then(|value| value.to_str()) else {
            continue;
        };
        let Some(owner) = sidecar_owner(file_name) else {
            continue;
        };
        if directory.join(format!("{owner}.mp4")).exists() {
            continue;
        }
        health.orphaned_bytes += entry.metadata().map(|meta| meta.len()).unwrap_or(0);
        health
            .orphaned_sidecars
            .push(path.to_string_lossy().to_string());
    }
    health.unsaved_projects = list()
        .iter()
        .filter(|entry| sidecar(Path::new(&entry.path), "recordly.json").is_none())
        .count() as u32;
    health.orphaned_sidecars.sort();
    health
}

/// Removes the orphaned sidecars reported by [`health`].
pub fn cleanup() -> Result<u32, String> {
    let mut removed = 0;
    for path in health().orphaned_sidecars {
        if std::fs::remove_file(&path).is_ok() {
            removed += 1;
        }
    }
    Ok(removed)
}

fn entry_for(path: PathBuf) -> Option<RecordingEntry> {
    let metadata = std::fs::metadata(&path).ok()?;
    if !metadata.is_file() {
        return None;
    }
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
    Some(RecordingEntry {
        path: path.to_string_lossy().to_string(),
        name,
        thumbnail: sidecar(&path, "jpg").map(|path| path.to_string_lossy().to_string()),
        cursor: sidecar(&path, "cursor.json").map(|path| path.to_string_lossy().to_string()),
        webcam: webcam_sidecar(&path).map(|path| path.to_string_lossy().to_string()),
        created_at_ms,
        size_bytes: metadata.len(),
    })
}

fn thumbnail(video: &Path) -> Option<PathBuf> {
    let target = video.with_extension("jpg");
    let status = std::process::Command::new(crate::media_tools::ffmpeg())
        .args(["-y", "-nostdin", "-ss", "0.5", "-i"])
        .arg(video)
        .args(["-frames:v", "1", "-vf", "scale=480:-1", "-q:v", "3"])
        .arg(&target)
        .status()
        .ok()?;
    status.success().then_some(target)
}

/// Copies an MP4 into the Recordly library and creates its thumbnail.
pub fn import(source: &str) -> Result<RecordingEntry, String> {
    let source_path = PathBuf::from(source);
    if source_path.extension().and_then(|value| value.to_str()) != Some("mp4") {
        return Err("Import supports MP4 files".to_string());
    }
    if !source_path.is_file() {
        return Err("The selected file is not available".to_string());
    }
    let directory = recordings_dir();
    std::fs::create_dir_all(&directory).map_err(|error| error.to_string())?;
    let raw_name = source_path
        .file_stem()
        .and_then(|value| value.to_str())
        .unwrap_or("Imported");
    let mut name: String = raw_name
        .chars()
        .map(|character| {
            if character.is_ascii_alphanumeric() || matches!(character, '-' | '_' | ' ') {
                character
            } else {
                '_'
            }
        })
        .collect();
    name = name.trim().to_string();
    if name.is_empty() {
        name = "Imported".to_string();
    }
    let mut target = directory.join(format!("{name}.mp4"));
    let mut suffix = 2;
    while target.exists() {
        target = directory.join(format!("{name} ({suffix}).mp4"));
        suffix += 1;
    }
    std::fs::copy(&source_path, &target).map_err(|error| error.to_string())?;
    let _ = thumbnail(&target);
    entry_for(target).ok_or_else(|| "Imported file could not be added".to_string())
}

pub fn ensure_thumbnail(path: &str) -> Result<Option<String>, String> {
    let video = validate(path)?;
    let target = match sidecar(&video, "jpg") {
        Some(path) => path,
        None => thumbnail(&video).ok_or_else(|| "Thumbnail generation failed".to_string())?,
    };
    Ok(Some(target.to_string_lossy().to_string()))
}

pub fn import_wallpaper(source: &str) -> Result<String, String> {
    let source_path = PathBuf::from(source);
    let extension = source_path
        .extension()
        .and_then(|value| value.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    if !matches!(
        extension.as_str(),
        "png" | "jpg" | "jpeg" | "webp" | "webm" | "mp4" | "mov" | "m4v"
    ) {
        return Err("Wallpapers support PNG, JPEG, WebP, WebM and MP4".to_string());
    }
    if !source_path.is_file() {
        return Err("The selected wallpaper is not available".to_string());
    }
    let directory = recordings_dir().join("wallpapers");
    std::fs::create_dir_all(&directory).map_err(|error| error.to_string())?;
    let raw_name = source_path
        .file_stem()
        .and_then(|value| value.to_str())
        .unwrap_or("Wallpaper");
    let mut name: String = raw_name
        .chars()
        .map(|character| {
            if character.is_ascii_alphanumeric() || matches!(character, '-' | '_' | ' ') {
                character
            } else {
                '_'
            }
        })
        .collect();
    name = name.trim().to_string();
    if name.is_empty() {
        name = "Wallpaper".to_string();
    }
    let mut target = directory.join(format!("{name}.{extension}"));
    let mut suffix = 2;
    while target.exists() {
        target = directory.join(format!("{name} ({suffix}).{extension}"));
        suffix += 1;
    }
    std::fs::copy(&source_path, &target).map_err(|error| error.to_string())?;
    Ok(target.to_string_lossy().to_string())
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
        video.with_extension("webcam.webm"),
        video.with_extension("video-only.mp4"),
        video.with_extension("muxed.mp4"),
        video.with_extension("recordly.json"),
        video.with_extension("recordly.json.bak"),
        video.with_extension("srt"),
        video.with_extension("vtt"),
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

pub fn save_webcam(video_path: &str, data: &str) -> Result<String, String> {
    use base64::Engine;
    let video = validate(video_path)?;
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(data)
        .map_err(|error| error.to_string())?;
    let target = video.with_extension("webcam.webm");
    std::fs::write(&target, bytes).map_err(|error| error.to_string())?;
    Ok(target.to_string_lossy().to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn maps_sidecars_to_their_recording_stem() {
        assert_eq!(sidecar_owner("clip.recordly.json"), Some("clip".to_string()));
        assert_eq!(
            sidecar_owner("clip.recordly.json.bak"),
            Some("clip".to_string())
        );
        assert_eq!(sidecar_owner("clip.cursor.json"), Some("clip".to_string()));
        assert_eq!(sidecar_owner("clip.webcam.webm"), Some("clip".to_string()));
        assert_eq!(sidecar_owner("clip.jpg"), Some("clip".to_string()));
        assert_eq!(sidecar_owner("clip.mp4"), None);
    }
}
