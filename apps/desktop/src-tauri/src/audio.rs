//! WASAPI capture for microphone and system audio.
//!
//! Audio is captured to 48 kHz, 16-bit, stereo WAV files on separate threads.
//! When recording stops, the recorder muxes the WAV files into the MP4 with
//! ffmpeg. This avoids blocking the Media Foundation video encoder while audio
//! is still being brought up.

use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::thread::JoinHandle;

use serde::Deserialize;

#[derive(Clone, Copy, Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioOptions {
    pub microphone: bool,
    pub system_audio: bool,
}

pub struct AudioCapture {
    files: Vec<PathBuf>,
    handles: Vec<JoinHandle<()>>,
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

pub fn start(options: AudioOptions, stop: Arc<AtomicBool>) -> Option<AudioCapture> {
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
        handles.push(spawn_source(false, path, stop.clone()));
    }
    if options.system_audio {
        let path = directory.join("system.wav");
        files.push(path.clone());
        handles.push(spawn_source(true, path, stop));
    }

    Some(AudioCapture { files, handles })
}

fn spawn_source(loopback: bool, path: PathBuf, stop: Arc<AtomicBool>) -> JoinHandle<()> {
    std::thread::spawn(move || {
        if let Err(error) = capture_loop(loopback, path.clone(), stop) {
            eprintln!(
                "[audio] {} capture failed: {error}",
                path.file_stem().unwrap_or_default().to_string_lossy()
            );
        }
    })
}

#[cfg(target_os = "windows")]
fn capture_loop(
    loopback: bool,
    path: PathBuf,
    stop: Arc<AtomicBool>,
) -> Result<(), Box<dyn std::error::Error>> {
    use wasapi::{initialize_mta, DeviceEnumerator, Direction, SampleType, StreamMode, WaveFormat};

    let _ = initialize_mta();
    let enumerator = DeviceEnumerator::new()?;
    let device = if loopback {
        enumerator.get_default_device(&Direction::Render)?
    } else {
        enumerator.get_default_device(&Direction::Capture)?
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
    let mut writer = hound::WavWriter::create(&path, spec)?;

    while !stop.load(Ordering::SeqCst) {
        capture.read_from_device_to_deque(&mut bytes)?;
        while bytes.len() >= 2 {
            let low = bytes.pop_front().unwrap_or_default() as u16;
            let high = bytes.pop_front().unwrap_or_default() as u16;
            writer.write_sample(i16::from_le_bytes([low as u8, high as u8]))?;
        }
        let _ = event.wait_for_event(200);
    }

    client.stop_stream()?;
    writer.finalize()?;
    Ok(())
}

#[cfg(not(target_os = "windows"))]
fn capture_loop(
    _loopback: bool,
    _path: PathBuf,
    _stop: Arc<AtomicBool>,
) -> Result<(), Box<dyn std::error::Error>> {
    Err("Audio capture is only available on Windows".into())
}
