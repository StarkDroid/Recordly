//! WASAPI capture for microphone and system audio.
//!
//! Audio is captured to 48 kHz, 16-bit, stereo WAV files on separate threads.
//! When recording stops, the recorder muxes the WAV files into the MP4 with
//! ffmpeg. This avoids blocking the Media Foundation video encoder while audio
//! is still being brought up.

use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use std::sync::Arc;
use std::thread::JoinHandle;

use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioOptions {
    pub microphone: bool,
    pub system_audio: bool,
    #[serde(default)]
    pub microphone_name: Option<String>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioInputDevice {
    pub name: String,
    pub is_default: bool,
}

pub struct AudioCapture {
    files: Vec<PathBuf>,
    handles: Vec<JoinHandle<()>>,
}

/// A microphone capture session that only reports levels.
pub struct Monitor {
    stop: Arc<AtomicBool>,
    handle: JoinHandle<()>,
}

impl Monitor {
    pub fn finish(self) {
        self.stop.store(true, Ordering::SeqCst);
        let _ = self.handle.join();
    }
}

/// Opens the selected microphone and continuously updates `level` (0-100)
/// until the returned monitor is finished. Used for the HUD meter while idle.
pub fn start_monitor(
    microphone_name: Option<String>,
    level: Arc<AtomicU32>,
    stop: Arc<AtomicBool>,
) -> Monitor {
    let thread_stop = stop.clone();
    let handle = std::thread::spawn(move || {
        if let Err(error) = capture_loop(false, microphone_name, None, thread_stop, Some(level)) {
            eprintln!("[audio] microphone monitor failed: {error}");
        }
    });
    Monitor { stop, handle }
}

impl AudioCapture {
    /// Wait for the capture threads and return the WAV files that were written.
    pub fn finish(self) -> Vec<PathBuf> {
        for handle in self.handles {
            let _ = handle.join();
        }
        self.files
    }
}

/// Capture-capable devices with their WASAPI friendly names. The HUD uses
/// these names directly so the selected device always matches the capture
/// backend, independent of browser device labels.
#[cfg(target_os = "windows")]
pub fn list_input_devices() -> Vec<AudioInputDevice> {
    use wasapi::{initialize_mta, DeviceEnumerator, Direction};

    let _ = initialize_mta();
    let Ok(enumerator) = DeviceEnumerator::new() else {
        return Vec::new();
    };
    let default_name = enumerator
        .get_default_device(&Direction::Capture)
        .ok()
        .and_then(|device| device.get_friendlyname().ok());
    let Ok(collection) = enumerator.get_device_collection(&Direction::Capture) else {
        return Vec::new();
    };
    let count = collection.get_nbr_devices().unwrap_or(0);
    let mut devices = Vec::with_capacity(count as usize);
    for index in 0..count {
        let Ok(device) = collection.get_device_at_index(index) else {
            continue;
        };
        let Ok(name) = device.get_friendlyname() else {
            continue;
        };
        if name.trim().is_empty() {
            continue;
        }
        devices.push(AudioInputDevice {
            is_default: default_name.as_deref() == Some(name.as_str()),
            name,
        });
    }
    devices
}

#[cfg(not(target_os = "windows"))]
pub fn list_input_devices() -> Vec<AudioInputDevice> {
    Vec::new()
}

pub fn start(
    options: AudioOptions,
    stop: Arc<AtomicBool>,
    level: Arc<AtomicU32>,
) -> Option<AudioCapture> {
    if !options.microphone && !options.system_audio {
        return None;
    }

    let directory = std::env::temp_dir().join(format!(
        "recordly-audio-{}",
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_millis()
    ));
    let _ = std::fs::create_dir_all(&directory);

    let mut files = Vec::new();
    let mut handles = Vec::new();

    if options.microphone {
        let path = directory.join("microphone.wav");
        files.push(path.clone());
        handles.push(spawn_source(
            false,
            options.microphone_name.clone(),
            Some(path),
            stop.clone(),
            Some(level),
        ));
    }
    if options.system_audio {
        let path = directory.join("system.wav");
        files.push(path.clone());
        handles.push(spawn_source(true, None, Some(path), stop, None));
    }

    Some(AudioCapture { files, handles })
}

fn spawn_source(
    loopback: bool,
    microphone_name: Option<String>,
    path: Option<PathBuf>,
    stop: Arc<AtomicBool>,
    level: Option<Arc<AtomicU32>>,
) -> JoinHandle<()> {
    std::thread::spawn(move || {
        let label = path
            .as_ref()
            .and_then(|path| path.file_stem())
            .map(|name| name.to_string_lossy().to_string())
            .unwrap_or_else(|| "monitor".to_string());
        if let Err(error) = capture_loop(loopback, microphone_name, path, stop, level) {
            eprintln!("[audio] {label} capture failed: {error}");
        }
    })
}

#[cfg(target_os = "windows")]
fn capture_loop(
    loopback: bool,
    microphone_name: Option<String>,
    path: Option<PathBuf>,
    stop: Arc<AtomicBool>,
    level: Option<Arc<AtomicU32>>,
) -> Result<(), Box<dyn std::error::Error>> {
    use wasapi::{initialize_mta, DeviceEnumerator, Direction, SampleType, StreamMode, WaveFormat};

    let _ = initialize_mta();
    let enumerator = DeviceEnumerator::new()?;
    let device = if loopback {
        enumerator.get_default_device(&Direction::Render)?
    } else {
        match microphone_name.as_deref().filter(|name| !name.is_empty()) {
            Some(wanted) => {
                let collection = enumerator.get_device_collection(&Direction::Capture)?;
                let count = collection.get_nbr_devices().unwrap_or(0);
                let mut selected = None;
                for index in 0..count {
                    let Ok(candidate) = collection.get_device_at_index(index) else {
                        continue;
                    };
                    let name = candidate.get_friendlyname().unwrap_or_default();
                    let name_lower = name.to_lowercase();
                    let wanted_lower = wanted.to_lowercase();
                    if name_lower == wanted_lower
                        || name_lower.contains(&wanted_lower)
                        || wanted_lower.contains(&name_lower)
                    {
                        selected = Some(candidate);
                        break;
                    }
                }
                selected.unwrap_or(enumerator.get_default_device(&Direction::Capture)?)
            }
            None => enumerator.get_default_device(&Direction::Capture)?,
        }
    };
    let mut client = device.get_iaudioclient()?;
    let format = WaveFormat::new(16, 16, &SampleType::Int, 48_000, 2, None);
    let (_, min_time) = client.get_device_period()?;
    let mode = StreamMode::EventsShared {
        autoconvert: true,
        buffer_duration_hns: min_time,
    };
    client.initialize_client(&format, &Direction::Capture, &mode)?;
    let event = client.set_get_eventhandle()?;
    let capture = client.get_audiocaptureclient()?;
    let mut bytes = std::collections::VecDeque::new();
    client.start_stream()?;

    let spec = hound::WavSpec {
        channels: 2,
        sample_rate: 48_000,
        bits_per_sample: 16,
        sample_format: hound::SampleFormat::Int,
    };
    let mut writer = match &path {
        Some(path) => Some(hound::WavWriter::create(path, spec)?),
        None => None,
    };

    while !stop.load(Ordering::SeqCst) {
        capture.read_from_device_to_deque(&mut bytes)?;
        let mut peak = 0u16;
        while bytes.len() >= 2 {
            let low = bytes.pop_front().unwrap_or_default() as u16;
            let high = bytes.pop_front().unwrap_or_default() as u16;
            let sample = i16::from_le_bytes([low as u8, high as u8]);
            peak = peak.max(sample.unsigned_abs());
            if let Some(writer) = writer.as_mut() {
                writer.write_sample(sample)?;
            }
        }
        if let Some(level) = &level {
            let normalized = (f32::from(peak) / f32::from(i16::MAX)).sqrt().min(1.0);
            let target = (normalized * 100.0).round() as u32;
            let current = level.load(Ordering::Relaxed);
            // Rise instantly, fall gradually so the meter stays readable.
            level.store(target.max(current.saturating_sub(3)), Ordering::Relaxed);
        }
        let _ = event.wait_for_event(200);
    }

    if let Some(level) = &level {
        level.store(0, Ordering::Relaxed);
    }
    client.stop_stream()?;
    if let Some(writer) = writer {
        writer.finalize()?;
    }
    Ok(())
}

#[cfg(not(target_os = "windows"))]
fn capture_loop(
    _loopback: bool,
    _microphone_name: Option<String>,
    _path: Option<PathBuf>,
    _stop: Arc<AtomicBool>,
    _level: Option<Arc<AtomicU32>>,
) -> Result<(), Box<dyn std::error::Error>> {
    Err("Audio capture is only available on Windows".into())
}

#[cfg(all(test, target_os = "windows"))]
mod tests {
    use super::*;

    #[test]
    #[ignore = "requires Windows audio hardware"]
    fn lists_capture_devices() {
        let devices = list_input_devices();
        assert!(
            !devices.is_empty(),
            "expected at least one capture device"
        );
        assert!(devices.iter().any(|device| device.is_default) || devices.len() > 1);
    }
}
