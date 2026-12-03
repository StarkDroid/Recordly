use serde::Serialize;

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

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![app_version, core_info])
        .run(tauri::generate_context!())
        .expect("error while running Recordly");
}
