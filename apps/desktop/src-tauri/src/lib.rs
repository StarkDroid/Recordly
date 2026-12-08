mod audio;
mod autostart;
mod capture_sources;
mod cursor;
mod editor;
mod geometry;
mod hud_hit_test;
mod media_assets;
mod media_tools;
mod permissions;
mod recorder;
mod recordings;
mod state;
mod tray;
mod wallpapers;
mod window_manager;

use serde::Serialize;
use state::{AppState, HudRegion, RecordingState};
use tauri::{AppHandle, Emitter, Manager, State, WindowEvent};
use window_manager::{MonitorInfo, WindowInfo, WindowKind};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct CoreInfo {
    version: &'static str,
    capture: bool,
    audio: bool,
    cursor: bool,
    export: bool,
}

#[tauri::command]
fn app_version() -> &'static str {
    env!("CARGO_PKG_VERSION")
}

#[tauri::command]
fn core_info() -> CoreInfo {
    let capabilities = recordly_core::capabilities();
    CoreInfo {
        version: recordly_core::CORE_VERSION,
        capture: capabilities.capture,
        audio: capabilities.audio,
        cursor: capabilities.cursor,
        export: capabilities.export,
    }
}

#[tauri::command]
async fn open_window(
    app: AppHandle,
    kind: WindowKind,
    permission: Option<String>,
    seconds: Option<u32>,
) -> Result<Vec<WindowInfo>, String> {
    if kind == WindowKind::CapturePicker {
        return window_manager::open_capture_picker(&app);
    }
    let extra = match (kind, permission.as_deref()) {
        (WindowKind::PermissionAccessory, Some(value)) => Some(format!("permission={value}")),
        (WindowKind::Countdown, _) => seconds.map(|value| format!("seconds={}", value.min(60))),
        _ => None,
    };
    let info = if let Some(extra) = extra.as_deref() {
        window_manager::destroy(&app, kind)?;
        window_manager::open_with_query(&app, kind, Some(extra))?
    } else {
        window_manager::open(&app, kind)?
    };
    Ok(vec![info])
}

#[tauri::command]
async fn show_window(app: AppHandle, kind: WindowKind) -> Result<Vec<WindowInfo>, String> {
    if kind == WindowKind::HudOverlay {
        return window_manager::show_hud(&app).map(|info| vec![info]);
    }
    if kind == WindowKind::CapturePicker {
        return window_manager::open_capture_picker(&app);
    }
    window_manager::open(&app, kind).map(|info| vec![info])
}

#[tauri::command]
async fn hide_window(
    app: AppHandle,
    state: State<'_, AppState>,
    kind: WindowKind,
) -> Result<(), String> {
    if kind == WindowKind::HudOverlay {
        state
            .hud_hidden_by_user
            .store(true, std::sync::atomic::Ordering::SeqCst);
    }
    window_manager::hide(&app, kind)
}

#[tauri::command]
async fn close_window(app: AppHandle, kind: WindowKind) -> Result<(), String> {
    window_manager::close(&app, kind)
}

#[tauri::command]
async fn show_onboarding_intro(app: AppHandle) -> Result<(), String> {
    if let Some(window) = app.get_webview_window(WindowKind::OnboardingIntro.label()) {
        window.show().map_err(|error| error.to_string())?;
        window
            .set_always_on_top(true)
            .map_err(|error| error.to_string())?;
    }
    Ok(())
}

#[tauri::command]
async fn cancel_countdown(app: AppHandle) {
    let _ = app.emit("recordly://countdown-cancelled", ());
    let _ = window_manager::close(&app, WindowKind::Countdown);
}

#[tauri::command]
async fn list_capture_sources(app: AppHandle) -> Vec<capture_sources::CaptureSource> {
    capture_sources::discover(&app)
}

#[tauri::command]
fn list_windows(app: AppHandle) -> Vec<WindowInfo> {
    window_manager::list(&app)
}

#[tauri::command]
fn list_monitors(app: AppHandle) -> Result<Vec<MonitorInfo>, String> {
    window_manager::monitor_list(&app)
}

#[tauri::command]
async fn finish_onboarding_intro(app: AppHandle) -> Result<(), String> {
    window_manager::finish_onboarding_intro(&app)
}

#[tauri::command]
fn permission_status() -> permissions::PermissionStatus {
    permissions::status()
}

#[tauri::command]
fn get_recording_state(state: State<AppState>) -> RecordingState {
    state.recording_state()
}

#[tauri::command]
fn get_selected_source(state: State<AppState>) -> Option<state::SourceSelection> {
    state
        .selected_source
        .lock()
        .ok()
        .and_then(|source| source.clone())
}

#[tauri::command]
fn set_selected_source(
    app: AppHandle,
    state: State<AppState>,
    source: Option<state::SourceSelection>,
) -> Option<state::SourceSelection> {
    if let Ok(mut stored) = state.selected_source.lock() {
        *stored = source.clone();
    }
    let _ = app.emit("recordly://selected-source", source.clone());
    source
}

#[tauri::command]
async fn start_recording(
    app: AppHandle,
    state: State<'_, AppState>,
    source_id: String,
    source_name: Option<String>,
    audio: audio::AudioOptions,
    video: recorder::VideoOptions,
) -> Result<recorder::RecordingInfo, String> {
    if let Ok(mut slot) = state.microphone_monitor.lock() {
        if let Some(monitor) = slot.take() {
            monitor.finish();
        }
    }
    let info = recorder::start(&app, &state, source_id, source_name, audio, video)?;
    state
        .recording
        .store(true, std::sync::atomic::Ordering::SeqCst);
    Ok(info)
}

#[tauri::command]
fn list_bundled_wallpapers(app: AppHandle) -> Vec<wallpapers::BundledWallpaper> {
    wallpapers::list(&app)
}

#[tauri::command]
fn resource_directory(app: AppHandle) -> Option<String> {
    wallpapers::resource_root(&app)
}

#[tauri::command]
fn desktop_wallpaper() -> Option<String> {
    wallpapers::desktop()
}

#[tauri::command]
fn onboarding_media(app: AppHandle) -> media_assets::OnboardingMedia {
    media_assets::onboarding(&app)
}

#[tauri::command]
fn get_launch_at_login() -> bool {
    autostart::is_enabled()
}

#[tauri::command]
fn set_launch_at_login(enabled: bool) -> Result<bool, String> {
    autostart::set_enabled(enabled)
}

#[tauri::command]
fn list_audio_inputs() -> Vec<audio::AudioInputDevice> {
    audio::list_input_devices()
}

#[tauri::command]
fn get_audio_level(state: State<AppState>) -> u32 {
    state
        .audio_level
        .load(std::sync::atomic::Ordering::Relaxed)
}

#[tauri::command]
fn start_microphone_monitor(state: State<AppState>, microphone_name: Option<String>) {
    if let Ok(mut slot) = state.microphone_monitor.lock() {
        if let Some(monitor) = slot.take() {
            monitor.finish();
        }
        *slot = Some(audio::start_monitor(
            microphone_name,
            state.audio_level.clone(),
            std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false)),
        ));
    }
}

#[tauri::command]
fn stop_microphone_monitor(state: State<AppState>) {
    if let Ok(mut slot) = state.microphone_monitor.lock() {
        if let Some(monitor) = slot.take() {
            monitor.finish();
        }
    }
    state
        .audio_level
        .store(0, std::sync::atomic::Ordering::SeqCst);
}

#[tauri::command]
async fn stop_recording(state: State<'_, AppState>, discard: bool) -> Result<(), String> {
    recorder::stop(&state, discard)
}

#[tauri::command]
async fn set_recording_paused(state: State<'_, AppState>, paused: bool) -> Result<(), String> {
    recorder::set_paused(&state, paused)
}

#[tauri::command]
async fn accept_capture_area(
    app: AppHandle,
    x: i32,
    y: i32,
    width: u32,
    height: u32,
) -> state::CaptureArea {
    let area = state::CaptureArea {
        x,
        y,
        width,
        height,
    };
    let _ = app.emit("recordly://capture-area", area.clone());
    window_manager::close(&app, WindowKind::CapturePicker).ok();
    area
}

#[tauri::command]
fn set_recording_state(
    app: AppHandle,
    state: State<AppState>,
    recording: bool,
    source_name: Option<String>,
) -> RecordingState {
    tray::set_recording(&app, recording, source_name);
    state.recording_state()
}

#[tauri::command]
fn set_hud_interactive_regions(
    app: AppHandle,
    state: State<AppState>,
    regions: Vec<HudRegion>,
) -> Result<(), String> {
    window_manager::set_hud_regions(&state, regions);
    hud_hit_test::sync(&app);
    Ok(())
}

#[tauri::command]
fn quit_app(app: AppHandle) {
    app.exit(0);
}

#[tauri::command]
fn list_recordings() -> Vec<recordings::RecordingEntry> {
    recordings::list()
}

#[tauri::command]
fn delete_recording(path: String) -> Result<(), String> {
    recordings::delete(&path)
}

#[tauri::command]
fn reveal_recording(path: String) -> Result<(), String> {
    recordings::reveal(&path)
}

#[tauri::command]
fn recordings_directory() -> String {
    recordings::current_directory()
}

#[tauri::command]
fn set_recordings_directory(path: String) -> Result<String, String> {
    recordings::set_directory(&path)
}

#[tauri::command]
fn library_health() -> recordings::LibraryHealth {
    recordings::health()
}

#[tauri::command]
fn cleanup_library() -> Result<u32, String> {
    recordings::cleanup()
}

#[tauri::command]
fn import_recording(source: String) -> Result<recordings::RecordingEntry, String> {
    recordings::import(&source)
}

#[tauri::command]
fn ensure_recording_thumbnail(path: String) -> Result<Option<String>, String> {
    recordings::ensure_thumbnail(&path)
}

#[tauri::command]
fn export_captions(
    video_path: String,
    captions: Vec<editor::CaptionEntry>,
    format: String,
) -> Result<String, String> {
    editor::export_captions(&video_path, &captions, &format)
}

#[tauri::command]
fn import_wallpaper(source: String) -> Result<String, String> {
    recordings::import_wallpaper(&source)
}

#[tauri::command]
fn import_webcam(video_path: String, source: String) -> Result<String, String> {
    recordings::import_webcam(&video_path, &source)
}

#[tauri::command]
fn save_webcam(video_path: String, data: String) -> Result<String, String> {
    recordings::save_webcam(&video_path, &data)
}

#[tauri::command]
fn load_project(video_path: String) -> Result<Option<serde_json::Value>, String> {
    editor::load_project(&video_path)
}

#[tauri::command]
fn save_project(video_path: String, project: serde_json::Value) -> Result<(), String> {
    editor::save_project(&video_path, project)
}

#[tauri::command]
async fn export_recording(
    app: AppHandle,
    options: editor::ExportOptions,
) -> Result<String, String> {
    let handle = app.clone();
    let output = tauri::async_runtime::spawn_blocking(move || {
        editor::export_with_progress(options, |progress| {
            let _ = handle.emit(
                "export-progress",
                serde_json::json!({ "progress": progress }),
            );
        })
    })
    .await
    .map_err(|error| error.to_string())??;
    let _ = recordings::ensure_thumbnail(&output);
    Ok(output)
}

#[tauri::command]
fn cancel_export() {
    editor::cancel_export();
}

fn handle_window_event(window: &tauri::Window, event: &WindowEvent) {
    match event {
        WindowEvent::CloseRequested { api, .. }
            if window.label() == WindowKind::HudOverlay.label() =>
        {
            // The close button hides the bar; quitting goes through the tray.
            api.prevent_close();
            let app = window.app_handle().clone();
            std::thread::spawn(move || {
                let _ = window_manager::hide(&app, WindowKind::HudOverlay);
            });
        }
        WindowEvent::Destroyed => {
            if window.label() == WindowKind::HudOverlay.label() {
                window_manager::note_recording_owner_lost(window.app_handle());
            } else {
                let app = window.app_handle().clone();
                std::thread::spawn(move || {
                    std::thread::sleep(std::time::Duration::from_millis(150));
                    window_manager::restore_hud_if_idle(&app);
                });
            }
        }
        _ => {}
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            let app = app.clone();
            std::thread::spawn(move || {
                let _ = window_manager::show_hud(&app);
            });
        }))
        .manage(AppState::default())
        .invoke_handler(tauri::generate_handler![
            app_version,
            core_info,
            open_window,
            show_window,
            hide_window,
            close_window,
            list_windows,
            list_capture_sources,
            list_monitors,
            finish_onboarding_intro,
            permission_status,
            get_recording_state,
            set_recording_state,
            cancel_countdown,
            show_onboarding_intro,
            get_selected_source,
            set_selected_source,
            start_recording,
            list_audio_inputs,
            get_audio_level,
            start_microphone_monitor,
            stop_microphone_monitor,
            list_bundled_wallpapers,
            resource_directory,
            desktop_wallpaper,
            onboarding_media,
            get_launch_at_login,
            set_launch_at_login,
            stop_recording,
            set_recording_paused,
            accept_capture_area,
            set_hud_interactive_regions,
            quit_app,
            list_recordings,
            recordings_directory,
            set_recordings_directory,
            library_health,
            cleanup_library,
            delete_recording,
            reveal_recording,
            import_recording,
            ensure_recording_thumbnail,
            import_wallpaper,
            import_webcam,
            save_webcam,
            export_captions,
            load_project,
            save_project,
            export_recording,
            cancel_export
        ])
        .setup(|app| {
            let handle = app.handle().clone();
            tray::create(&handle)?;
            window_manager::bootstrap(&handle)?;
            Ok(())
        })
        .on_window_event(handle_window_event)
        .run(tauri::generate_context!())
        .expect("error while running Recordly");
}
