//! Locates the ffmpeg and ffprobe binaries at runtime.
//!
//! Packaged builds can ship the tools in `resources/` next to the executable.
//! Development builds fall back to `PATH`, and both can be overridden with
//! `RECORDLY_FFMPEG_PATH` / `RECORDLY_FFPROBE_PATH`.

use std::path::{Path, PathBuf};

fn resolve(env_key: &str, file_name: &str, fallback: &str) -> String {
    if let Ok(path) = std::env::var(env_key) {
        if !path.trim().is_empty() {
            return path;
        }
    }
    if let Ok(executable) = std::env::current_exe() {
        if let Some(directory) = executable.parent() {
            for candidate in candidates(directory, file_name) {
                if candidate.is_file() {
                    return candidate.to_string_lossy().to_string();
                }
            }
        }
    }
    fallback.to_string()
}

fn candidates(directory: &Path, file_name: &str) -> Vec<PathBuf> {
    vec![
        directory.join(file_name),
        directory.join("resources").join(file_name),
        directory.join("../Resources").join(file_name),
    ]
}

pub fn ffmpeg() -> String {
    resolve("RECORDLY_FFMPEG_PATH", "ffmpeg.exe", "ffmpeg")
}

pub fn ffprobe() -> String {
    resolve("RECORDLY_FFPROBE_PATH", "ffprobe.exe", "ffprobe")
}
