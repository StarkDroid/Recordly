//! Tray icon, tray menu and the stop-from-tray contract.

use std::sync::atomic::Ordering;

use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, Manager,
};

use crate::state::AppState;

const TRAY_ID: &str = "recordly-tray";
const MENU_OPEN: &str = "tray-open";
const MENU_STOP: &str = "tray-stop";
const MENU_QUIT: &str = "tray-quit";

fn menu_for(app: &AppHandle, recording: bool) -> tauri::Result<Menu<tauri::Wry>> {
    if recording {
        let show = MenuItem::with_id(app, MENU_OPEN, "Show Controls", true, None::<&str>)?;
        let stop = MenuItem::with_id(app, MENU_STOP, "Stop Recording", true, None::<&str>)?;
        Menu::with_items(app, &[&show, &stop])
    } else {
        let open = MenuItem::with_id(app, MENU_OPEN, "Open Recordly", true, None::<&str>)?;
        let quit = MenuItem::with_id(app, MENU_QUIT, "Quit", true, None::<&str>)?;
        Menu::with_items(app, &[&open, &quit])
    }
}

fn handle_menu(app: &AppHandle, id: &str) {
    match id {
        MENU_OPEN => {
            let app = app.clone();
            std::thread::spawn(move || {
                let _ = crate::window_manager::show_hud(&app);
            });
        }
        MENU_STOP => {
            // The recording pipeline owns the actual stop. Emit the same event
            // the HUD listens to, then let the renderer confirm through
            // `set_recording_state`.
            let _ = app.emit("recordly://stop-recording", ());
        }
        MENU_QUIT => app.exit(0),
        _ => {}
    }
}

pub fn create(app: &AppHandle) -> tauri::Result<()> {
    let menu = menu_for(app, false)?;
    let mut builder = TrayIconBuilder::with_id(TRAY_ID)
        .menu(&menu)
        .show_menu_on_left_click(false)
        .tooltip("Recordly");

    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    } else {
        let icon = tauri::image::Image::from_bytes(include_bytes!("../icons/32x32.png"))?;
        builder = builder.icon(icon);
    }

    builder
        .on_menu_event(|app, event| handle_menu(app, event.id().as_ref()))
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                ..
            } = event
            {
                let app = tray.app_handle().clone();
                std::thread::spawn(move || {
                    let _ = crate::window_manager::show_hud(&app);
                });
            }
        })
        .build(app)?;

    Ok(())
}

/// Refresh the menu and tooltip after the recording state changes.
pub fn refresh(app: &AppHandle, recording: bool, state: &AppState) {
    let Some(tray) = app.tray_by_id(TRAY_ID) else {
        return;
    };
    let source = state
        .source_name
        .lock()
        .map(|name| name.clone())
        .unwrap_or_default();
    let tooltip = if recording {
        if source.is_empty() {
            "Recording".to_string()
        } else {
            format!("Recording: {source}")
        }
    } else {
        "Recordly".to_string()
    };
    let _ = tray.set_tooltip(Some(tooltip));
    if let Ok(menu) = menu_for(app, recording) {
        let _ = tray.set_menu(Some(menu));
    }
}

pub fn set_recording(app: &AppHandle, recording: bool, source_name: Option<String>) {
    let state = app.state::<AppState>();
    state.recording.store(recording, Ordering::SeqCst);
    if let Some(name) = source_name {
        if let Ok(mut stored) = state.source_name.lock() {
            *stored = name;
        }
    }
    refresh(app, recording, &state);
}
