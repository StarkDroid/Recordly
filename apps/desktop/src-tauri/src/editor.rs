//! Editor project persistence and ffmpeg export.

use std::path::{Path, PathBuf};
use std::process::Command;

use serde::Deserialize;
use serde_json::Value;

fn recordings_dir() -> PathBuf {
    std::env::var_os("USERPROFILE")
        .map(PathBuf::from)
        .unwrap_or_else(std::env::temp_dir)
        .join("Videos")
        .join("Recordly")
}

fn validate_media(path: &str) -> Result<PathBuf, String> {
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

fn project_path(video: &Path) -> PathBuf {
    video.with_extension("recordly.json")
}

pub fn load_project(video_path: &str) -> Result<Option<Value>, String> {
    let video = validate_media(video_path)?;
    let path = project_path(&video);
    if !path.exists() {
        return Ok(None);
    }
    let contents = std::fs::read_to_string(path).map_err(|error| error.to_string())?;
    serde_json::from_str(&contents)
        .map(Some)
        .map_err(|error| error.to_string())
}

pub fn save_project(video_path: &str, project: Value) -> Result<(), String> {
    let video = validate_media(video_path)?;
    let path = project_path(&video);
    std::fs::write(
        path,
        serde_json::to_vec_pretty(&project).map_err(|error| error.to_string())?,
    )
    .map_err(|error| error.to_string())
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportOptions {
    pub input: String,
    pub output: String,
    pub trim_start: f64,
    pub trim_end: f64,
    pub format: String,
    pub width: Option<u32>,
    pub height: Option<u32>,
    pub fps: Option<u32>,
    #[serde(default)]
    pub overlays: Vec<TextOverlay>,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TextOverlay {
    pub kind: String,
    pub start: f64,
    pub end: f64,
    pub text: String,
    pub x: f64,
    pub y: f64,
    pub size: f64,
    pub color: String,
}

fn ffmpeg_filter_path(path: &Path) -> String {
    path.to_string_lossy()
        .replace('\\', "/")
        .replace(':', "\\:")
}

fn drawtext_filters(options: &ExportOptions, start: f64) -> (Vec<String>, Vec<PathBuf>) {
    let mut filters = Vec::new();
    let mut files = Vec::new();
    if options.overlays.is_empty() || options.format == "gif" {
        return (filters, files);
    }
    let scale = options.height.unwrap_or(1080) as f64 / 1080.0;
    let fontfile = ffmpeg_filter_path(Path::new("C:/Windows/Fonts/segoeui.ttf"));
    for (index, overlay) in options.overlays.iter().enumerate() {
        if overlay.text.trim().is_empty() {
            continue;
        }
        let overlay_start = (overlay.start - start).max(0.0);
        let overlay_end = (overlay.end - start).max(0.0);
        if overlay_end <= overlay_start {
            continue;
        }
        let text_path = std::env::temp_dir().join(format!(
            "recordly-overlay-{}-{index}.txt",
            std::process::id()
        ));
        if std::fs::write(&text_path, &overlay.text).is_err() {
            continue;
        }
        files.push(text_path.clone());
        let size = (overlay.size * scale).max(8.0);
        let color = overlay.color.trim_start_matches('#').to_string();
        let mut filter = format!(
            "drawtext=fontfile='{}':textfile='{}':x=(w-text_w)*{:.4}:y=(h-text_h)*{:.4}:fontsize={:.0}:fontcolor=0x{}:shadowcolor=black@0.55:shadowx=2:shadowy=2:enable='between(t,{:.3},{:.3})'",
            fontfile,
            ffmpeg_filter_path(&text_path),
            overlay.x.clamp(0.0, 1.0),
            overlay.y.clamp(0.0, 1.0),
            size,
            if color.len() == 6 { color } else { "ffffff".to_string() },
            overlay_start,
            overlay_end
        );
        if overlay.kind == "caption" {
            filter.push_str(":box=1:boxcolor=black@0.55:boxborderw=8");
        }
        filters.push(filter);
    }
    (filters, files)
}

fn ffmpeg() -> String {
    std::env::var("RECORDLY_FFMPEG_PATH").unwrap_or_else(|_| "ffmpeg".to_string())
}

pub fn export(options: ExportOptions) -> Result<String, String> {
    let input = validate_media(&options.input)?;
    let output = PathBuf::from(&options.output);
    if output.extension().is_none() {
        return Err("Export output needs a file extension".to_string());
    }
    if let Some(parent) = output.parent() {
        std::fs::create_dir_all(parent).map_err(|error| error.to_string())?;
    }

    let start = options.trim_start.max(0.0);
    let duration = (options.trim_end - start).max(0.05);
    let (overlay_filters, overlay_files) = drawtext_filters(&options, start);
    let mut command = Command::new(ffmpeg());
    command.arg("-y").arg("-nostdin");
    command.args(["-ss", &format!("{start:.3}")]);
    command.arg("-i").arg(&input);
    command.args(["-t", &format!("{duration:.3}")]);

    if options.format == "gif" {
        command.args([
            "-vf",
            "fps=15,scale=720:-1:flags=lanczos,split[s0][s1];[s0]palettegen[p];[s1][p]paletteuse",
            "-an",
            "-loop",
            "0",
        ]);
    } else {
        let fps = options.fps.unwrap_or(60);
        let mut chain = Vec::new();
        if let (Some(width), Some(height)) = (options.width, options.height) {
            chain.push(format!(
                "scale={width}:{height}:force_original_aspect_ratio=decrease,pad={width}:{height}:(ow-iw)/2:(oh-ih)/2"
            ));
        }
        chain.push(format!("fps={fps}"));
        chain.extend(overlay_filters);
        command.args(["-vf", &chain.join(",")]);
        command.args([
            "-c:v",
            "libx264",
            "-preset",
            "medium",
            "-crf",
            "18",
            "-c:a",
            "aac",
            "-b:a",
            "192k",
            "-movflags",
            "+faststart",
        ]);
    }

    command.arg(&output);
    let status = command
        .status()
        .map_err(|error| format!("Could not run ffmpeg: {error}"))?;
    for file in overlay_files {
        let _ = std::fs::remove_file(file);
    }
    if !status.success() {
        let _ = std::fs::remove_file(&output);
        return Err(format!("Export failed ({status})"));
    }
    Ok(output.to_string_lossy().to_string())
}

#[cfg(all(test, target_os = "windows"))]
mod tests {
    use super::*;

    #[test]
    #[ignore = "requires ffmpeg"]
    fn exports_a_trimmed_clip() {        let directory = recordings_dir().join("test-probe");
        let _ = std::fs::create_dir_all(&directory);
        let input = directory.join("input.mp4");
        let output = directory.join("output.mp4");
        let status = Command::new("ffmpeg")
            .args([
                "-y",
                "-nostdin",
                "-f",
                "lavfi",
                "-i",
                "testsrc=size=640x360:rate=30",
                "-t",
                "2",
                "-pix_fmt",
                "yuv420p",
            ])
            .arg(&input)
            .status()
            .expect("ffmpeg should be available");
        assert!(status.success());
        let exported = export(ExportOptions {
            input: input.to_string_lossy().to_string(),
            output: output.to_string_lossy().to_string(),
            trim_start: 0.2,
            trim_end: 1.0,
            format: "mp4".to_string(),
            width: Some(320),
            height: Some(180),
            fps: Some(30),
            overlays: Vec::new(),
        })
        .expect("export should succeed");
        assert!(std::path::Path::new(&exported).exists());
        let _ = std::fs::remove_dir_all(directory);
    }

    #[test]
    #[ignore = "requires ffmpeg"]
    fn burns_text_overlays_into_the_export() {
        let directory = recordings_dir().join("overlay-probe");
        let _ = std::fs::create_dir_all(&directory);
        let input = directory.join("input.mp4");
        let output = directory.join("output.mp4");
        let status = Command::new("ffmpeg")
            .args([
                "-y",
                "-nostdin",
                "-f",
                "lavfi",
                "-i",
                "testsrc=size=640x360:rate=30",
                "-t",
                "2",
                "-pix_fmt",
                "yuv420p",
            ])
            .arg(&input)
            .status()
            .expect("ffmpeg should be available");
        assert!(status.success());
        let exported = export(ExportOptions {
            input: input.to_string_lossy().to_string(),
            output: output.to_string_lossy().to_string(),
            trim_start: 0.0,
            trim_end: 2.0,
            format: "mp4".to_string(),
            width: Some(640),
            height: Some(360),
            fps: Some(30),
            overlays: vec![
                TextOverlay {
                    kind: "annotation".to_string(),
                    start: 0.0,
                    end: 2.0,
                    text: "Hello overlay".to_string(),
                    x: 0.5,
                    y: 0.4,
                    size: 36.0,
                    color: "#ffffff".to_string(),
                },
                TextOverlay {
                    kind: "caption".to_string(),
                    start: 0.0,
                    end: 2.0,
                    text: "Caption text".to_string(),
                    x: 0.5,
                    y: 0.9,
                    size: 24.0,
                    color: "#ffcc00".to_string(),
                },
            ],
        })
        .expect("overlay export should succeed");
        assert!(std::path::Path::new(&exported).exists());
        let _ = std::fs::remove_dir_all(directory);
    }
}
