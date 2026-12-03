//! Editor project persistence and ffmpeg export.

use std::collections::VecDeque;
use std::io::{BufRead, BufReader};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use serde::Deserialize;
use serde_json::Value;

static EXPORT_CANCEL: AtomicBool = AtomicBool::new(false);

pub fn cancel_export() {
    EXPORT_CANCEL.store(true, Ordering::SeqCst);
}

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

fn project_backup_path(video: &Path) -> PathBuf {
    video.with_extension("recordly.json.bak")
}

pub fn load_project(video_path: &str) -> Result<Option<Value>, String> {
    let video = validate_media(video_path)?;
    let path = project_path(&video);
    if !path.exists() {
        return Ok(None);
    }
    let contents = std::fs::read_to_string(&path).map_err(|error| error.to_string())?;
    match serde_json::from_str(&contents) {
        Ok(project) => Ok(Some(project)),
        Err(error) => {
            let backup = project_backup_path(&video);
            if let Ok(contents) = std::fs::read_to_string(backup) {
                if let Ok(project) = serde_json::from_str(&contents) {
                    let _ = std::fs::write(&path, contents);
                    return Ok(Some(project));
                }
            }
            Err(error.to_string())
        }
    }
}

pub fn save_project(video_path: &str, project: Value) -> Result<(), String> {
    let video = validate_media(video_path)?;
    let path = project_path(&video);
    if path.exists() {
        let _ = std::fs::copy(&path, project_backup_path(&video));
    }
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
    #[serde(default)]
    pub scene: SceneSettings,
    #[serde(default)]
    pub cursor: Option<CursorExport>,
    #[serde(default)]
    pub zooms: Vec<ZoomExport>,
    #[serde(default = "default_volume")]
    pub volume: f64,
    #[serde(default)]
    pub muted: bool,
    #[serde(default)]
    pub fade_in: f64,
    #[serde(default)]
    pub fade_out: f64,
    #[serde(default)]
    pub crop: CropSettings,
    #[serde(default)]
    pub webcam: Option<WebcamExport>,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WebcamExport {
    pub path: String,
    pub size: f64,
    pub x: f64,
    pub y: f64,
    pub mirror: bool,
    pub radius: f64,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct CropSettings {
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
}

impl Default for CropSettings {
    fn default() -> Self {
        Self {
            x: 0.0,
            y: 0.0,
            w: 1.0,
            h: 1.0,
        }
    }
}

fn default_volume() -> f64 {
    1.0
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ZoomExport {
    pub start: f64,
    pub end: f64,
    pub scale: f64,
    pub x: f64,
    pub y: f64,
}

#[derive(Clone, Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct SceneSettings {
    pub wallpaper: Option<String>,
    pub padding: f64,
    pub radius: f64,
    pub shadow: f64,
    pub blur: f64,
    pub remove_background: bool,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CursorExport {
    pub path: String,
    pub style: String,
    pub size: f64,
    pub click_effect: String,
    pub scale_on_click: bool,
    pub hide_when_idle: bool,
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

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CaptionEntry {
    pub start: f64,
    pub end: f64,
    pub text: String,
}

fn srt_timestamp(seconds: f64) -> String {
    let total_ms = (seconds.max(0.0) * 1000.0).round() as u64;
    let millis = total_ms % 1000;
    let total_seconds = total_ms / 1000;
    format!(
        "{:02}:{:02}:{:02},{:03}",
        total_seconds / 3600,
        (total_seconds % 3600) / 60,
        total_seconds % 60,
        millis
    )
}

fn vtt_timestamp(seconds: f64) -> String {
    srt_timestamp(seconds).replace(',', ".")
}

pub fn export_captions(
    video_path: &str,
    captions: &[CaptionEntry],
    format: &str,
) -> Result<String, String> {
    let video = validate_media(video_path)?;
    let extension = if format.eq_ignore_ascii_case("vtt") {
        "vtt"
    } else {
        "srt"
    };
    let target = video.with_extension(extension);
    let mut output = String::new();
    if extension == "vtt" {
        output.push_str("WEBVTT\n\n");
    }
    for (index, caption) in captions.iter().enumerate() {
        let text = caption.text.trim();
        if text.is_empty() {
            continue;
        }
        if extension == "srt" {
            output.push_str(&format!("{}\n", index + 1));
            output.push_str(&format!(
                "{} --> {}\n",
                srt_timestamp(caption.start),
                srt_timestamp(caption.end)
            ));
        } else {
            output.push_str(&format!(
                "{} --> {}\n",
                vtt_timestamp(caption.start),
                vtt_timestamp(caption.end)
            ));
        }
        output.push_str(text);
        output.push_str("\n\n");
    }
    std::fs::write(&target, output).map_err(|error| error.to_string())?;
    Ok(target.to_string_lossy().to_string())
}

#[derive(Deserialize)]
struct CursorTrackFile {
    samples: Vec<CursorSampleFile>,
}

#[derive(Deserialize)]
struct CursorSampleFile {
    t: u64,
    x: f32,
    y: f32,
    buttons: u8,
}

fn ass_time(seconds: f64) -> String {
    let centis = (seconds.max(0.0) * 100.0).round() as u64;
    format!(
        "{}:{:02}:{:02}.{:02}",
        centis / 360_000,
        (centis % 360_000) / 6_000,
        (centis % 6_000) / 100,
        centis % 100
    )
}

fn scaled_polygon(points: &[(f64, f64)], scale: f64, offset_x: f64, offset_y: f64) -> String {
    let mut path = String::new();
    for (index, (x, y)) in points.iter().enumerate() {
        path.push_str(if index == 0 { "m " } else { " l " });
        path.push_str(&format!(
            "{:.1} {:.1}",
            offset_x + x * scale,
            offset_y + y * scale
        ));
    }
    path
}

fn circle_points(radius: f64) -> Vec<(f64, f64)> {
    (0..14)
        .map(|index| {
            let angle = std::f64::consts::TAU * index as f64 / 14.0;
            (radius * angle.cos(), radius * angle.sin())
        })
        .collect()
}

/// Builds an ASS overlay so cursor motion and click effects are composited by
/// libass, which keeps the exporter independent of a per-frame renderer.
fn cursor_overlay(
    cursor: &CursorExport,
    trim_start: f64,
    duration: f64,
    width: u32,
    height: u32,
) -> Option<(PathBuf, Vec<PathBuf>)> {
    let contents = std::fs::read_to_string(&cursor.path).ok()?;
    let track: CursorTrackFile = serde_json::from_str(&contents).ok()?;
    if track.samples.len() < 2 {
        return None;
    }
    let mut script = String::new();
    script.push_str("[Script Info]\nScriptType: v4.00+\n");
    script.push_str(&format!(
        "PlayResX: {width}\nPlayResY: {height}\nWrapStyle: 2\n\n"
    ));
    script.push_str("[V4+ Styles]\n");
    script.push_str("Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\n");
    script.push_str("Style: Cursor,Segoe UI,20,&H00FFFFFF,&H00FFFFFF,&H00101010,&H00000000,-1,0,0,0,100,100,0,0,1,1,0,7,0,0,0,1\n\n");
    script.push_str("[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n");

    let origin = trim_start.max(0.0);
    let end_time = origin + duration;
    let scale = (cursor.size.max(1.0) * 4.0 * width as f64 / 1000.0) / 16.0;
    let pointer = [
        (3.0, 1.5),
        (12.5, 8.0),
        (8.6, 9.1),
        (11.0, 14.0),
        (9.0, 15.0),
        (6.6, 10.1),
        (3.0, 13.4),
    ];
    let is_circle = cursor.style == "circle" || cursor.style == "dot";
    let mut last_click = false;
    let mut index = 0;
    while index < track.samples.len() {
        let sample = &track.samples[index];
        let time = sample.t as f64 / 1000.0;
        if time < origin {
            last_click = sample.buttons & 1 != 0;
            index += 1;
            continue;
        }
        if time > end_time {
            break;
        }
        let next = track.samples.get((index + 3).min(track.samples.len() - 1));
        let next_time = next
            .map(|value| value.t as f64 / 1000.0)
            .unwrap_or(time + 0.05);
        let visible = if cursor.hide_when_idle {
            let back = index.saturating_sub(100);
            track.samples[back..=index]
                .iter()
                .any(|value| (value.x - sample.x).abs() + (value.y - sample.y).abs() > 0.004)
        } else {
            true
        };
        if visible {
            let x = sample.x as f64 * width as f64;
            let y = sample.y as f64 * height as f64;
            let next_x = next.map(|value| value.x as f64 * width as f64).unwrap_or(x);
            let next_y = next
                .map(|value| value.y as f64 * height as f64)
                .unwrap_or(y);
            let start_cs = time - origin;
            let end_cs = (next_time - origin).min(duration).max(start_cs + 0.02);
            let path = if is_circle {
                scaled_polygon(
                    &circle_points(6.0),
                    scale.max(1.0),
                    -6.0 * scale.max(1.0),
                    -6.0 * scale.max(1.0),
                )
            } else {
                scaled_polygon(&pointer, scale, 0.0, 0.0)
            };
            let scale_tag = if cursor.scale_on_click && sample.buttons & 1 != 0 {
                "\\fscx82\\fscy82"
            } else {
                ""
            };
            script.push_str(&format!(
                "Dialogue: 0,{},{},Cursor,,0,0,0,,{{\\an7\\move({x:.1},{y:.1},{next_x:.1},{next_y:.1})\\p1{scale_tag}}}{path}\n",
                ass_time(start_cs),
                ass_time(end_cs)
            ));
        }
        if cursor.click_effect != "none" && sample.buttons & 1 != 0 && !last_click {
            let x = sample.x as f64 * width as f64;
            let y = sample.y as f64 * height as f64;
            let radius = 3.0 * scale.max(1.0) + 6.0;
            let ring = scaled_polygon(
                &circle_points(radius),
                scale.max(1.0),
                -radius * scale.max(1.0),
                -radius * scale.max(1.0),
            );
            script.push_str(&format!(
                "Dialogue: 1,{},{},Cursor,,0,0,0,,{{\\an5\\pos({x:.1},{y:.1})\\p1\\1a&H99&}}{ring}\n",
                ass_time((time - origin).max(0.0)),
                ass_time((time - origin + 0.32).min(duration))
            ));
        }
        last_click = sample.buttons & 1 != 0;
        index += 3;
    }
    if !script.contains("Dialogue:") {
        return None;
    }
    let path = std::env::temp_dir().join(format!("recordly-cursor-{}.ass", std::process::id()));
    std::fs::write(&path, script).ok()?;
    Some((path.clone(), vec![path]))
}

fn zoom_filter(zooms: &[ZoomExport], width: u32, height: u32, fps: u32) -> Option<String> {
    if zooms.is_empty() {
        return None;
    }
    let relative: Vec<&ZoomExport> = zooms
        .iter()
        .filter(|zoom| zoom.end > zoom.start && zoom.scale > 1.001)
        .collect();
    if relative.is_empty() {
        return None;
    }
    let mut zoom_expr = "1".to_string();
    let mut x_expr = "(iw-iw/zoom)/2".to_string();
    let mut y_expr = "(ih-ih/zoom)/2".to_string();
    for zoom in &relative {
        let scale = zoom.scale.clamp(1.0, 3.0);
        let start = zoom.start.max(0.0);
        let end = zoom.end.max(start + 0.05);
        let x = zoom.x.clamp(0.0, 1.0);
        let y = zoom.y.clamp(0.0, 1.0);
        zoom_expr = format!("if(between(it,{start:.3},{end:.3}),{scale:.4},{zoom_expr})");
        x_expr = format!(
            "if(between(it,{start:.3},{end:.3}),max(0,min(iw-iw/zoom,iw*{x:.4}-iw/zoom/2)),{x_expr})"
        );
        y_expr = format!(
            "if(between(it,{start:.3},{end:.3}),max(0,min(ih-ih/zoom,ih*{y:.4}-ih/zoom/2)),{y_expr})"
        );
    }
    Some(format!(
        "zoompan=z='{zoom_expr}':x='{x_expr}':y='{y_expr}':d=1:s={width}x{height}:fps={fps}"
    ))
}

fn webcam_chain(webcam: &WebcamExport, index: usize, width: u32, height: u32) -> (String, String) {
    let target_width = even(width as f64 * webcam.size.clamp(5.0, 80.0) / 100.0).max(2);
    let target_height = even(target_width as f64 * 9.0 / 16.0).max(2);
    let radius = webcam.radius.max(0.0) * target_width as f64 / 500.0;
    let flip = if webcam.mirror { "hflip," } else { "" };
    let mut prep = format!(
        "[{index}:v]scale={target_width}:{target_height}:force_original_aspect_ratio=increase,crop={target_width}:{target_height},{flip}format=rgba"
    );
    if radius >= 1.0 {
        prep.push(',');
        prep.push_str(&rounded_alpha(radius.min(target_height as f64 / 2.0)));
    }
    prep.push_str("[cam]");
    let x = (webcam.x.clamp(0.0, 1.0) * width as f64 - target_width as f64 / 2.0)
        .clamp(0.0, (width - target_width) as f64);
    let y = (webcam.y.clamp(0.0, 1.0) * height as f64 - target_height as f64 / 2.0)
        .clamp(0.0, (height - target_height) as f64);
    let overlay = format!("[base][cam]overlay={x:.1}:{y:.1}:shortest=1");
    (prep, overlay)
}

fn ffmpeg() -> String {
    crate::media_tools::ffmpeg()
}

fn ffprobe() -> String {
    crate::media_tools::ffprobe()
}

fn probe_dimensions(input: &Path) -> Option<(u32, u32)> {
    let output = Command::new(ffprobe())
        .args([
            "-v",
            "error",
            "-select_streams",
            "v:0",
            "-show_entries",
            "stream=width,height",
            "-of",
            "csv=p=0",
        ])
        .arg(input)
        .output()
        .ok()?;
    if !output.status.success() {
        return None;
    }
    let text = String::from_utf8_lossy(&output.stdout);
    let mut parts = text.trim().split(',');
    let width = parts.next()?.trim().parse().ok()?;
    let height = parts.next()?.trim().parse().ok()?;
    Some((width, height))
}

/// Pull the first two hex colours out of a CSS gradient string.
fn gradient_colors(css: &str) -> Option<(String, String)> {
    let mut colors = Vec::new();
    let bytes = css.as_bytes();
    let mut index = 0;
    while index + 7 <= bytes.len() {
        if bytes[index] == b'#' {
            let hex = &css[index + 1..index + 7];
            if hex.bytes().all(|byte| byte.is_ascii_hexdigit()) {
                colors.push(hex.to_ascii_lowercase());
                index += 7;
                continue;
            }
        }
        index += 1;
    }
    match colors.as_slice() {
        [first, second, ..] => Some((first.clone(), second.clone())),
        [single] => Some((single.clone(), single.clone())),
        _ => None,
    }
}

fn even(value: f64) -> u32 {
    ((value.round() as u32) / 2) * 2
}

fn background_source(scene: &SceneSettings, width: u32, height: u32, fps: u32) -> String {
    if let Some(wallpaper) = scene.wallpaper.as_deref() {
        if wallpaper.starts_with("linear-gradient") || wallpaper.starts_with("radial-gradient") {
            if let Some((first, second)) = gradient_colors(wallpaper) {
                return format!(
                    "gradients=s={width}x{height}:c0=0x{first}:c1=0x{second}:x0=0:y0=0:x1={width}:y1={height}:r={fps}"
                );
            }
        }
        if let Some(hex) = gradient_colors(wallpaper) {
            return format!("color=c=0x{}:s={width}x{height}:r={fps}", hex.0);
        }
    }
    format!("color=c=0x0b1220:s={width}x{height}:r={fps}")
}

fn rounded_alpha(radius: f64) -> String {
    let r = radius.max(0.0).round() as u32;
    format!(
        "geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='if(lte(hypot(X-clip(X,{r},W-{r}),Y-clip(Y,{r},H-{r})),{r}),255,0)'"
    )
}

#[allow(dead_code)]
pub fn export(options: ExportOptions) -> Result<String, String> {
    export_with_progress(options, |_| {})
}

pub fn export_with_progress<F: FnMut(f64)>(
    options: ExportOptions,
    mut on_progress: F,
) -> Result<String, String> {
    EXPORT_CANCEL.store(false, Ordering::SeqCst);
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
    let fps = options.fps.unwrap_or(60);
    let (overlay_filters, mut overlay_files) = drawtext_filters(&options, start);
    let source_dimensions = probe_dimensions(&input);
    let output_width = options
        .width
        .or(source_dimensions.map(|value| value.0))
        .unwrap_or(1920)
        & !1;
    let output_height = options
        .height
        .or(source_dimensions.map(|value| value.1))
        .unwrap_or(1080)
        & !1;

    let cursor_file = options
        .cursor
        .as_ref()
        .and_then(|cursor| cursor_overlay(cursor, start, duration, output_width, output_height));
    let subtitle_filter = cursor_file
        .as_ref()
        .map(|(path, _)| format!(",subtitles=filename='{}'", ffmpeg_filter_path(path)))
        .unwrap_or_default();
    if let Some((_, files)) = &cursor_file {
        overlay_files.extend(files.iter().cloned());
    }
    let adjusted_zooms: Vec<ZoomExport> = options
        .zooms
        .iter()
        .map(|zoom| ZoomExport {
            start: (zoom.start - start).max(0.0),
            end: (zoom.end - start).max(0.0),
            scale: zoom.scale,
            x: zoom.x,
            y: zoom.y,
        })
        .filter(|zoom| zoom.end > zoom.start)
        .collect();
    let zoom = zoom_filter(&adjusted_zooms, output_width, output_height, fps);
    let crop = &options.crop;
    let crop_filter = if (crop.w - 1.0).abs() > 0.001
        || (crop.h - 1.0).abs() > 0.001
        || crop.x.abs() > 0.001
        || crop.y.abs() > 0.001
    {
        format!(
            "crop=iw*{:.4}:ih*{:.4}:iw*{:.4}:ih*{:.4},",
            crop.w.clamp(0.05, 1.0),
            crop.h.clamp(0.05, 1.0),
            crop.x.clamp(0.0, 0.95),
            crop.y.clamp(0.0, 0.95)
        )
    } else {
        String::new()
    };
    let video_prefix = format!(
        "{crop_filter}{}",
        zoom.map(|value| format!("{value},")).unwrap_or_default()
    );

    let use_scene = options.format != "gif"
        && !options.scene.remove_background
        && options.scene.wallpaper.is_some();

    let mut command = Command::new(ffmpeg());
    command.arg("-y").arg("-nostdin");
    command.args(["-ss", &format!("{start:.3}")]);
    command.arg("-i").arg(&input);
    if use_scene {
        if let Some(path) = options
            .scene
            .wallpaper
            .as_deref()
            .and_then(|value| value.strip_prefix("file:"))
        {
            command.args(["-loop", "1", "-i"]).arg(path);
        } else {
            command.args(["-f", "lavfi", "-i"]);
            command.arg(background_source(
                &options.scene,
                output_width,
                output_height,
                fps,
            ));
        }
    }
    let webcam_input = if let Some(webcam) = options
        .webcam
        .as_ref()
        .filter(|webcam| Path::new(&webcam.path).is_file())
    {
        let index = if use_scene { 2 } else { 1 };
        if start > 0.0 {
            command.args(["-ss", &format!("{start:.3}")]);
        }
        command.arg("-i").arg(&webcam.path);
        Some((index, webcam.clone()))
    } else {
        None
    };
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
        let drawtext = if overlay_filters.is_empty() {
            String::new()
        } else {
            format!(",{}", overlay_filters.join(","))
        };
        if use_scene {
            let padding = options.scene.padding.clamp(0.0, 30.0) / 100.0;
            let foreground_width = even(output_width as f64 * (1.0 - padding * 2.0)).max(2);
            let foreground_height = even(output_height as f64 * (1.0 - padding * 2.0)).max(2);
            let radius = options.scene.radius.max(0.0) * output_width as f64 / 1000.0;
            let mut foreground = format!(
                "[0:v]{video_prefix}scale={foreground_width}:{foreground_height}:force_original_aspect_ratio=decrease,format=rgba"
            );
            if radius >= 1.0 {
                foreground.push(',');
                foreground.push_str(&rounded_alpha(radius.min(foreground_height as f64 / 2.0)));
            }
            let background = format!(
                "[1:v]scale={output_width}:{output_height}:force_original_aspect_ratio=increase,crop={output_width}:{output_height},format=rgba[bg]"
            );
            if let Some((index, webcam)) = &webcam_input {
                let (webcam_prep, webcam_overlay) =
                    webcam_chain(webcam, *index, output_width, output_height);
                let filter_complex = format!(
                    "{background};{foreground}[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2:shortest=1,fps={fps}{subtitle_filter}{drawtext}[base];{webcam_prep};{webcam_overlay},format=yuv420p[v]"
                );
                command.args(["-filter_complex", &filter_complex]);
                command.args(["-map", "[v]", "-map", "0:a?"]);
            } else {
                let filter_complex = format!(
                    "{background};{foreground}[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2:shortest=1,fps={fps}{subtitle_filter}{drawtext},format=yuv420p[v]"
                );
                command.args(["-filter_complex", &filter_complex]);
                command.args(["-map", "[v]", "-map", "0:a?"]);
            }
        } else {
            let base = if let (Some(width), Some(height)) = (options.width, options.height) {
                format!(
                    "{video_prefix}scale={width}:{height}:force_original_aspect_ratio=decrease,pad={width}:{height}:(ow-iw)/2:(oh-ih)/2,fps={fps}{subtitle_filter}{drawtext}"
                )
            } else {
                format!("{video_prefix}fps={fps}{subtitle_filter}{drawtext}")
            };
            if let Some((index, webcam)) = &webcam_input {
                let (webcam_prep, webcam_overlay) =
                    webcam_chain(webcam, *index, output_width, output_height);
                let filter_complex =
                    format!("[0:v]{base}[base];{webcam_prep};{webcam_overlay},format=yuv420p[v]");
                command.args(["-filter_complex", &filter_complex]);
                command.args(["-map", "[v]", "-map", "0:a?"]);
            } else {
                command.args(["-vf", &base]);
            }
        }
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
        if options.muted {
            command.arg("-an");
        } else {
            let mut audio_filters = Vec::new();
            let volume = options.volume.clamp(0.0, 2.0);
            if (volume - 1.0).abs() > 0.01 {
                audio_filters.push(format!("volume={volume:.3}"));
            }
            if options.fade_in > 0.0 {
                audio_filters.push(format!(
                    "afade=t=in:st=0:d={:.3}",
                    options.fade_in.min(duration)
                ));
            }
            if options.fade_out > 0.0 {
                audio_filters.push(format!(
                    "afade=t=out:st={:.3}:d={:.3}",
                    (duration - options.fade_out).max(0.0),
                    options.fade_out.min(duration)
                ));
            }
            if !audio_filters.is_empty() {
                command.args(["-af", &audio_filters.join(",")]);
            }
        }
    }

    command.args(["-progress", "pipe:1", "-nostats", "-loglevel", "error"]);
    command.stdout(Stdio::piped()).stderr(Stdio::piped());
    command.arg(&output);
    let mut child = match command.spawn() {
        Ok(child) => child,
        Err(error) => {
            for file in &overlay_files {
                let _ = std::fs::remove_file(file);
            }
            return Err(format!("Could not run ffmpeg: {error}"));
        }
    };

    let (sender, receiver) = mpsc::channel::<f64>();
    if let Some(stdout) = child.stdout.take() {
        std::thread::spawn(move || {
            let reader = BufReader::new(stdout);
            for line in reader.lines().map_while(Result::ok) {
                let time = line
                    .strip_prefix("out_time_us=")
                    .or_else(|| line.strip_prefix("out_time_ms="))
                    .and_then(|value| value.trim().parse::<f64>().ok());
                if let Some(microseconds) = time {
                    let progress = (microseconds / (duration * 1_000_000.0)).clamp(0.0, 1.0);
                    let _ = sender.send(progress);
                }
            }
        });
    }
    let diagnostics = Arc::new(Mutex::new(VecDeque::<String>::new()));
    if let Some(stderr) = child.stderr.take() {
        let diagnostics = diagnostics.clone();
        std::thread::spawn(move || {
            let reader = BufReader::new(stderr);
            for line in reader.lines().map_while(Result::ok) {
                if line.trim().is_empty() {
                    continue;
                }
                if let Ok(mut list) = diagnostics.lock() {
                    list.push_back(line);
                    while list.len() > 10 {
                        list.pop_front();
                    }
                }
            }
        });
    }

    on_progress(0.0);
    let status = loop {
        while let Ok(progress) = receiver.try_recv() {
            on_progress(progress);
        }
        if EXPORT_CANCEL.load(Ordering::SeqCst) {
            let _ = child.kill();
            let _ = child.wait();
            for file in &overlay_files {
                let _ = std::fs::remove_file(file);
            }
            let _ = std::fs::remove_file(&output);
            return Err("Export cancelled".to_string());
        }
        match child.try_wait() {
            Ok(Some(status)) => break status,
            Ok(None) => std::thread::sleep(Duration::from_millis(80)),
            Err(error) => {
                let _ = child.kill();
                for file in &overlay_files {
                    let _ = std::fs::remove_file(file);
                }
                let _ = std::fs::remove_file(&output);
                return Err(error.to_string());
            }
        }
    };
    while let Ok(progress) = receiver.try_recv() {
        on_progress(progress);
    }
    for file in &overlay_files {
        let _ = std::fs::remove_file(file);
    }
    if !status.success() {
        let _ = std::fs::remove_file(&output);
        let detail = diagnostics
            .lock()
            .ok()
            .map(|lines| lines.iter().cloned().collect::<Vec<_>>().join(" · "))
            .unwrap_or_default();
        return Err(if detail.is_empty() {
            format!("Export failed ({status})")
        } else {
            format!("Export failed ({status}): {detail}")
        });
    }
    on_progress(1.0);
    Ok(output.to_string_lossy().to_string())
}

#[cfg(all(test, target_os = "windows"))]
mod tests {
    use super::*;

    #[test]
    #[ignore = "requires ffmpeg"]
    fn exports_a_trimmed_clip() {
        let directory = recordings_dir().join("test-probe");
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
            scene: SceneSettings::default(),
            cursor: None,
            zooms: Vec::new(),
            volume: 1.0,
            muted: false,
            fade_in: 0.0,
            fade_out: 0.0,
            crop: CropSettings::default(),
            webcam: None,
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
            scene: SceneSettings::default(),
            cursor: None,
            zooms: Vec::new(),
            volume: 1.0,
            muted: false,
            fade_in: 0.0,
            fade_out: 0.0,
            crop: CropSettings::default(),
            webcam: None,
        })
        .expect("overlay export should succeed");
        assert!(std::path::Path::new(&exported).exists());
        let _ = std::fs::remove_dir_all(directory);
    }

    #[test]
    #[ignore = "requires ffmpeg"]
    fn composites_a_gradient_scene_with_padding() {
        let directory = recordings_dir().join("scene-probe");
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
                "testsrc=size=1280x720:rate=30",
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
            trim_end: 1.5,
            format: "mp4".to_string(),
            width: Some(1280),
            height: Some(720),
            fps: Some(30),
            overlays: Vec::new(),
            scene: SceneSettings {
                wallpaper: Some("linear-gradient(135deg, #1e3a8a 0%, #0f172a 100%)".to_string()),
                padding: 8.0,
                radius: 36.0,
                shadow: 20.0,
                blur: 0.0,
                remove_background: false,
            },
            cursor: None,
            zooms: Vec::new(),
            volume: 1.0,
            muted: false,
            fade_in: 0.0,
            fade_out: 0.0,
            crop: CropSettings::default(),
            webcam: None,
        })
        .expect("scene export should succeed");
        assert!(std::path::Path::new(&exported).exists());
        let _ = std::fs::remove_dir_all(directory);
    }

    #[test]
    #[ignore = "requires ffmpeg"]
    fn composites_the_cursor_overlay() {
        let directory = recordings_dir().join("cursor-export-probe");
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
        let mut samples = Vec::new();
        for frame in 0..120 {
            let t = frame * 16;
            samples.push(serde_json::json!({
                "t": t,
                "x": 0.2 + (frame as f64 / 120.0) * 0.6,
                "y": 0.45,
                "buttons": if (35..55).contains(&frame) { 1 } else { 0 },
            }));
        }
        let cursor_path = directory.join("cursor.json");
        std::fs::write(
            &cursor_path,
            serde_json::to_vec(&serde_json::json!({
                "version": 1,
                "source_id": "screen:0",
                "width": 640,
                "height": 360,
                "samples": samples,
            }))
            .unwrap(),
        )
        .unwrap();
        let exported = export(ExportOptions {
            input: input.to_string_lossy().to_string(),
            output: output.to_string_lossy().to_string(),
            trim_start: 0.0,
            trim_end: 1.5,
            format: "mp4".to_string(),
            width: Some(640),
            height: Some(360),
            fps: Some(30),
            overlays: Vec::new(),
            scene: SceneSettings::default(),
            cursor: Some(CursorExport {
                path: cursor_path.to_string_lossy().to_string(),
                style: "default".to_string(),
                size: 6.0,
                click_effect: "ripple".to_string(),
                scale_on_click: true,
                hide_when_idle: false,
            }),
            zooms: Vec::new(),
            volume: 1.0,
            muted: false,
            fade_in: 0.0,
            fade_out: 0.0,
            crop: CropSettings::default(),
            webcam: None,
        })
        .expect("cursor export should succeed");
        assert!(std::path::Path::new(&exported).exists());
        let _ = std::fs::remove_dir_all(directory);
    }

    #[test]
    #[ignore = "requires ffmpeg"]
    fn applies_zoom_regions() {
        let directory = recordings_dir().join("zoom-export-probe");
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
            overlays: Vec::new(),
            scene: SceneSettings::default(),
            cursor: None,
            zooms: vec![ZoomExport {
                start: 0.2,
                end: 1.4,
                scale: 1.5,
                x: 0.35,
                y: 0.55,
            }],
            volume: 1.0,
            muted: false,
            fade_in: 0.0,
            fade_out: 0.0,
            crop: CropSettings::default(),
            webcam: None,
        })
        .expect("zoom export should succeed");
        assert!(std::path::Path::new(&exported).exists());
        let _ = std::fs::remove_dir_all(directory);
    }

    #[test]
    #[ignore = "requires ffmpeg"]
    fn composites_an_image_wallpaper() {
        let directory = recordings_dir().join("wallpaper-export-probe");
        let _ = std::fs::create_dir_all(&directory);
        let input = directory.join("input.mp4");
        let output = directory.join("output.mp4");
        let wallpaper = directory.join("wallpaper.png");
        let video = Command::new("ffmpeg")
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
        assert!(video.success());
        let image = Command::new("ffmpeg")
            .args([
                "-y",
                "-nostdin",
                "-f",
                "lavfi",
                "-i",
                "color=c=0x7c3aed:s=800x600",
                "-frames:v",
                "1",
            ])
            .arg(&wallpaper)
            .status()
            .expect("ffmpeg should be available");
        assert!(image.success());
        let exported = export(ExportOptions {
            input: input.to_string_lossy().to_string(),
            output: output.to_string_lossy().to_string(),
            trim_start: 0.0,
            trim_end: 1.5,
            format: "mp4".to_string(),
            width: Some(640),
            height: Some(360),
            fps: Some(30),
            overlays: Vec::new(),
            scene: SceneSettings {
                wallpaper: Some(format!("file:{}", wallpaper.to_string_lossy())),
                padding: 6.0,
                radius: 18.0,
                shadow: 20.0,
                blur: 0.0,
                remove_background: false,
            },
            cursor: None,
            zooms: Vec::new(),
            volume: 1.0,
            muted: false,
            fade_in: 0.0,
            fade_out: 0.0,
            crop: CropSettings::default(),
            webcam: None,
        })
        .expect("wallpaper export should succeed");
        assert!(std::path::Path::new(&exported).exists());
        let _ = std::fs::remove_dir_all(directory);
    }

    #[test]
    #[ignore = "requires ffmpeg"]
    fn applies_crop_before_padding() {
        let directory = recordings_dir().join("crop-export-probe");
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
            trim_end: 1.0,
            format: "mp4".to_string(),
            width: Some(640),
            height: Some(360),
            fps: Some(30),
            overlays: Vec::new(),
            scene: SceneSettings::default(),
            cursor: None,
            zooms: Vec::new(),
            volume: 1.0,
            muted: false,
            fade_in: 0.0,
            fade_out: 0.0,
            crop: CropSettings {
                x: 0.1,
                y: 0.1,
                w: 0.8,
                h: 0.8,
            },
            webcam: None,
        })
        .expect("crop export should succeed");
        assert!(std::path::Path::new(&exported).exists());
        let _ = std::fs::remove_dir_all(directory);
    }

    #[test]
    fn writes_srt_and_vtt_sidecars() {
        let directory = recordings_dir().join("captions-probe");
        let _ = std::fs::create_dir_all(&directory);
        let input = directory.join("input.mp4");
        std::fs::write(&input, b"probe").unwrap();
        let captions = vec![
            CaptionEntry {
                start: 0.5,
                end: 1.75,
                text: "First line".to_string(),
            },
            CaptionEntry {
                start: 2.0,
                end: 3.0,
                text: "Second line".to_string(),
            },
        ];
        let srt = export_captions(&input.to_string_lossy(), &captions, "srt").unwrap();
        let srt_text = std::fs::read_to_string(srt).unwrap();
        assert!(srt_text.contains("00:00:00,500 --> 00:00:01,750"));
        assert!(srt_text.contains("First line"));
        let vtt = export_captions(&input.to_string_lossy(), &captions, "vtt").unwrap();
        let vtt_text = std::fs::read_to_string(vtt).unwrap();
        assert!(vtt_text.starts_with("WEBVTT"));
        assert!(vtt_text.contains("00:00:02.000 --> 00:00:03.000"));
        let _ = std::fs::remove_dir_all(directory);
    }

    #[test]
    #[ignore = "requires ffmpeg"]
    fn composites_a_webcam_overlay() {
        let directory = recordings_dir().join("webcam-export-probe");
        let _ = std::fs::create_dir_all(&directory);
        let input = directory.join("input.mp4");
        let output = directory.join("output.mp4");
        let webcam = directory.join("webcam.webm");
        let video = Command::new("ffmpeg")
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
        assert!(video.success());
        let camera = Command::new("ffmpeg")
            .args([
                "-y",
                "-nostdin",
                "-f",
                "lavfi",
                "-i",
                "testsrc2=size=320x180:rate=30",
                "-t",
                "2",
                "-c:v",
                "libvpx-vp9",
                "-an",
            ])
            .arg(&webcam)
            .status()
            .expect("ffmpeg should be available");
        assert!(camera.success());
        let exported = export(ExportOptions {
            input: input.to_string_lossy().to_string(),
            output: output.to_string_lossy().to_string(),
            trim_start: 0.0,
            trim_end: 1.5,
            format: "mp4".to_string(),
            width: Some(640),
            height: Some(360),
            fps: Some(30),
            overlays: Vec::new(),
            scene: SceneSettings::default(),
            cursor: None,
            zooms: Vec::new(),
            volume: 1.0,
            muted: false,
            fade_in: 0.0,
            fade_out: 0.0,
            crop: CropSettings::default(),
            webcam: Some(WebcamExport {
                path: webcam.to_string_lossy().to_string(),
                size: 26.0,
                x: 0.8,
                y: 0.8,
                mirror: true,
                radius: 18.0,
            }),
        })
        .expect("webcam export should succeed");
        assert!(std::path::Path::new(&exported).exists());
        let _ = std::fs::remove_dir_all(directory);
    }
}
