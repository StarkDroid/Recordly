//! Window manager for the rewrite.
//!
//! Every Recordly surface is a separate Tauri webview selected by the same
//! `?windowType=` query the reference app uses. Geometry, transparency and
//! stacking flags come from [`crate::geometry`] so the contract stays testable.

use std::sync::atomic::Ordering;

use serde::{Deserialize, Serialize};
use tauri::{
    AppHandle, Emitter, Manager, Monitor, State, WebviewUrl, WebviewWindow, WebviewWindowBuilder,
    WindowEvent,
};

use crate::geometry::{self, Area};
use crate::state::AppState;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Deserialize, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum WindowKind {
    Editor,
    HudOverlay,
    SourceSelector,
    Countdown,
    UpdateToast,
    CapturePicker,
    Onboarding,
    OnboardingIntro,
    PermissionAccessory,
}

impl WindowKind {
    pub const ALL: [Self; 9] = [
        Self::Editor,
        Self::HudOverlay,
        Self::SourceSelector,
        Self::Countdown,
        Self::UpdateToast,
        Self::CapturePicker,
        Self::Onboarding,
        Self::OnboardingIntro,
        Self::PermissionAccessory,
    ];

    pub fn slug(self) -> &'static str {
        match self {
            Self::Editor => "editor",
            Self::HudOverlay => "hud-overlay",
            Self::SourceSelector => "source-selector",
            Self::Countdown => "countdown",
            Self::UpdateToast => "update-toast",
            Self::CapturePicker => "capture-picker",
            Self::Onboarding => "onboarding",
            Self::OnboardingIntro => "onboarding-intro",
            Self::PermissionAccessory => "permission-accessory",
        }
    }

    /// Stable window label. Capture pickers use a monitor suffix.
    pub fn label(self) -> &'static str {
        self.slug()
    }

    pub fn title(self) -> &'static str {
        match self {
            Self::Editor => "Recordly Editor",
            Self::Onboarding => "Welcome to Recordly",
            _ => "Recordly",
        }
    }

    pub fn transparent(self) -> bool {
        !matches!(self, Self::Editor | Self::Onboarding)
    }

    pub fn always_on_top(self) -> bool {
        matches!(
            self,
            Self::HudOverlay
                | Self::SourceSelector
                | Self::Countdown
                | Self::UpdateToast
                | Self::CapturePicker
                | Self::OnboardingIntro
                | Self::PermissionAccessory
        )
    }

    pub fn skip_taskbar(self) -> bool {
        matches!(
            self,
            Self::Countdown
                | Self::UpdateToast
                | Self::CapturePicker
                | Self::OnboardingIntro
                | Self::PermissionAccessory
        )
    }

    pub fn resizable(self) -> bool {
        matches!(self, Self::Editor | Self::SourceSelector | Self::Onboarding)
    }

    pub fn decorations(self) -> bool {
        // Every Recordly surface is frameless; the editor and onboarding draw
        // their own controls.
        false
    }
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WindowInfo {
    pub kind: WindowKind,
    pub label: String,
    pub visible: bool,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MonitorInfo {
    pub name: Option<String>,
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
    pub work_x: f64,
    pub work_y: f64,
    pub work_width: f64,
    pub work_height: f64,
    pub scale_factor: f64,
    pub primary: bool,
}

fn display_area(monitor: &Monitor) -> Area {
    let position = monitor.position();
    let size = monitor.size();
    Area::new(
        position.x as f64,
        position.y as f64,
        size.width as f64,
        size.height as f64,
    )
}

fn work_area(monitor: &Monitor) -> Area {
    let area = monitor.work_area();
    Area::new(
        area.position.x as f64,
        area.position.y as f64,
        area.size.width as f64,
        area.size.height as f64,
    )
}

fn primary_monitor(app: &AppHandle) -> Result<Monitor, String> {
    app.primary_monitor()
        .map_err(|error| error.to_string())?
        .ok_or_else(|| "No monitor is available".to_string())
}

fn monitor_info(monitor: &Monitor, primary: bool) -> MonitorInfo {
    let display = display_area(monitor);
    let work = work_area(monitor);
    MonitorInfo {
        name: monitor.name().cloned(),
        x: display.x,
        y: display.y,
        width: display.width,
        height: display.height,
        work_x: work.x,
        work_y: work.y,
        work_width: work.width,
        work_height: work.height,
        scale_factor: monitor.scale_factor(),
        primary,
    }
}

fn build_url(kind: WindowKind, extra: Option<&str>) -> String {
    let mut url = format!("index.html?windowType={}", kind.slug());
    if let Some(extra) = extra {
        url.push('&');
        url.push_str(extra);
    }
    url
}

/// Geometry in physical pixels plus the logical values Tauri expects.
struct Placement {
    area: Area,
    scale_factor: f64,
}

impl Placement {
    fn from_area(area: Area, monitor: &Monitor) -> Self {
        Self {
            area,
            scale_factor: monitor.scale_factor(),
        }
    }

    fn logical_x(&self) -> f64 {
        self.area.x / self.scale_factor
    }

    fn logical_y(&self) -> f64 {
        self.area.y / self.scale_factor
    }

    fn logical_width(&self) -> f64 {
        self.area.width / self.scale_factor
    }

    fn logical_height(&self) -> f64 {
        self.area.height / self.scale_factor
    }
}

fn kind_for_label(label: &str) -> Option<WindowKind> {
    WindowKind::ALL
        .into_iter()
        .find(|kind| label == kind.label() || label.starts_with(&format!("{}-", kind.slug())))
}

/// Remove the native Windows frame even when Tauri's window style keeps the
/// caption bits for non-resizable transparent windows.
#[cfg(target_os = "windows")]
fn strip_native_frame(window: &WebviewWindow) {
    use windows::Win32::Graphics::Dwm::{
        DwmSetWindowAttribute, DWMWA_BORDER_COLOR, DWMWA_COLOR_NONE,
        DWMWA_WINDOW_CORNER_PREFERENCE, DWMWCP_DONOTROUND,
    };
    use windows::Win32::UI::WindowsAndMessaging::{
        GetWindowLongPtrW, SetWindowLongPtrW, SetWindowPos, GWL_STYLE, SWP_FRAMECHANGED,
        SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE, SWP_NOZORDER, WS_BORDER, WS_CAPTION, WS_DLGFRAME,
        WS_MAXIMIZEBOX, WS_MINIMIZEBOX, WS_SYSMENU, WS_THICKFRAME,
    };

    let Ok(hwnd) = window.hwnd() else {
        return;
    };
    unsafe {
        let style = GetWindowLongPtrW(hwnd, GWL_STYLE);
        let remove = (WS_CAPTION.0
            | WS_THICKFRAME.0
            | WS_SYSMENU.0
            | WS_MINIMIZEBOX.0
            | WS_MAXIMIZEBOX.0
            | WS_BORDER.0
            | WS_DLGFRAME.0) as isize;
        SetWindowLongPtrW(hwnd, GWL_STYLE, style & !remove);
        let _ = SetWindowPos(
            hwnd,
            None,
            0,
            0,
            0,
            0,
            SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE | SWP_FRAMECHANGED,
        );

        // Transparent Recordly windows draw their own rounded cards. Windows
        // would otherwise add an accent border and round the window corners,
        // which shows up as coloured pixels outside the card radius.
        let no_border = DWMWA_COLOR_NONE;
        let _ = DwmSetWindowAttribute(
            hwnd,
            DWMWA_BORDER_COLOR,
            &no_border as *const _ as *const _,
            std::mem::size_of::<u32>() as u32,
        );
        let no_rounding = DWMWCP_DONOTROUND;
        let _ = DwmSetWindowAttribute(
            hwnd,
            DWMWA_WINDOW_CORNER_PREFERENCE,
            &no_rounding as *const _ as *const _,
            std::mem::size_of::<windows::Win32::Graphics::Dwm::DWM_WINDOW_CORNER_PREFERENCE>()
                as u32,
        );
    }
}

#[cfg(not(target_os = "windows"))]
fn strip_native_frame(_window: &WebviewWindow) {}

fn region_radius(kind: WindowKind) -> Option<f64> {
    match kind {
        WindowKind::Editor => Some(0.0),
        WindowKind::SourceSelector | WindowKind::UpdateToast => Some(16.0),
        WindowKind::PermissionAccessory => Some(24.0),
        _ => None,
    }
}

/// Clip transparent card windows to their CSS corner radius. DWM can draw an
/// accent border or a squared top edge when the window loses focus; a window
/// region removes every pixel outside the card shape.
#[cfg(target_os = "windows")]
fn apply_window_region(window: &WebviewWindow, radius: f64) {
    use windows::Win32::Graphics::Gdi::{CreateRoundRectRgn, SetWindowRgn};

    let Ok(hwnd) = window.hwnd() else {
        return;
    };
    let (Ok(size), Ok(scale_factor)) = (window.outer_size(), window.scale_factor()) else {
        return;
    };
    let width = size.width as i32;
    let height = size.height as i32;
    if width < 100 || height < 100 {
        return;
    }
    let radius = (radius * scale_factor).round() as i32;
    if radius * 2 >= width || radius * 2 >= height {
        return;
    }
    // A one-pixel inset removes the hairline Windows border from the editor.
    let inset = if radius == 0 { 2 } else { 0 };
    unsafe {
        let region = CreateRoundRectRgn(
            inset,
            inset,
            width + 1 - inset,
            height + 1 - inset,
            radius * 2,
            radius * 2,
        );
        if !region.is_invalid() {
            SetWindowRgn(hwnd, Some(region), true);
        }
    }
}

#[cfg(not(target_os = "windows"))]
fn apply_window_region(_window: &WebviewWindow, _radius: f64) {}

fn window_info(kind: WindowKind, window: &WebviewWindow) -> WindowInfo {
    WindowInfo {
        kind,
        label: window.label().to_string(),
        visible: window.is_visible().unwrap_or(false),
    }
}

/// Windows that occupy the desktop and cannot share it with the transparent
/// HUD on Windows. While one of these is open the HUD is hidden and restored
/// when the last one closes.
fn suppresses_hud(kind: WindowKind) -> bool {
    matches!(
        kind,
        WindowKind::Editor
            | WindowKind::Onboarding
            | WindowKind::OnboardingIntro
            | WindowKind::Countdown
            | WindowKind::UpdateToast
            | WindowKind::CapturePicker
    )
}

fn hide_hud_for(app: &AppHandle, kind: WindowKind) {
    if !suppresses_hud(kind) {
        return;
    }
    if let Some(hud) = app.get_webview_window(WindowKind::HudOverlay.label()) {
        let _ = hud.hide();
    }
}

/// Show the HUD again when no desktop surface is open and the user has not
/// hidden it themselves.
pub fn restore_hud_if_idle(app: &AppHandle) {
    let state = app.state::<AppState>();
    if state
        .hud_hidden_by_user
        .load(std::sync::atomic::Ordering::SeqCst)
    {
        return;
    }
    let busy = [
        WindowKind::Editor,
        WindowKind::Onboarding,
        WindowKind::OnboardingIntro,
        WindowKind::Countdown,
        WindowKind::UpdateToast,
        WindowKind::CapturePicker,
    ]
    .into_iter()
    .any(|kind| app.get_webview_window(kind.label()).is_some());
    if busy {
        return;
    }
    if let Some(hud) = app.get_webview_window(WindowKind::HudOverlay.label()) {
        let _ = hud.show();
    }
}

fn show_existing(window: &WebviewWindow, focus: bool) -> Result<(), String> {
    window.show().map_err(|error| error.to_string())?;
    if focus {
        window.set_focus().map_err(|error| error.to_string())?;
    }
    Ok(())
}

/// Open (or focus) a singleton window.
pub fn open(app: &AppHandle, kind: WindowKind) -> Result<WindowInfo, String> {
    hide_hud_for(app, kind);
    if kind == WindowKind::CapturePicker {
        let windows = open_capture_picker(app)?;
        return windows
            .into_iter()
            .next()
            .ok_or_else(|| "No display is available for the capture picker".to_string());
    }

    if let Some(window) = app.get_webview_window(kind.label()) {
        let focus = !matches!(
            kind,
            WindowKind::HudOverlay | WindowKind::OnboardingIntro | WindowKind::PermissionAccessory
        );
        show_existing(&window, focus)?;
        return Ok(window_info(kind, &window));
    }

    create_window(app, kind, None).map(|window| window_info(kind, &window))
}

/// Open the HUD without focusing it. Used by the tray and startup path.
pub fn show_hud(app: &AppHandle) -> Result<WindowInfo, String> {
    if let Some(state) = app.try_state::<AppState>() {
        state
            .hud_hidden_by_user
            .store(false, std::sync::atomic::Ordering::SeqCst);
    }
    let window = match app.get_webview_window(WindowKind::HudOverlay.label()) {
        Some(window) => window,
        None => create_window(app, WindowKind::HudOverlay, None)?,
    };
    window.show().map_err(|error| error.to_string())?;
    window
        .set_always_on_top(true)
        .map_err(|error| error.to_string())?;
    Ok(window_info(WindowKind::HudOverlay, &window))
}

pub fn hide(app: &AppHandle, kind: WindowKind) -> Result<(), String> {
    if let Some(window) = app.get_webview_window(kind.label()) {
        window.hide().map_err(|error| error.to_string())?;
    }
    if kind == WindowKind::HudOverlay {
        close_launch_overlays(app);
    }
    Ok(())
}

fn close_launch_overlays(app: &AppHandle) {
    for kind in [
        WindowKind::SourceSelector,
        WindowKind::Countdown,
        WindowKind::UpdateToast,
    ] {
        if let Some(window) = app.get_webview_window(kind.label()) {
            let _ = window.close();
        }
    }
    close_capture_picker(app);
}

pub fn close(app: &AppHandle, kind: WindowKind) -> Result<(), String> {
    if kind == WindowKind::CapturePicker {
        close_capture_picker(app);
        return Ok(());
    }
    if let Some(window) = app.get_webview_window(kind.label()) {
        window.close().map_err(|error| error.to_string())?;
    }
    Ok(())
}

/// Remove a window immediately so it can be rebuilt with a different query.
pub fn destroy(app: &AppHandle, kind: WindowKind) -> Result<(), String> {
    if kind == WindowKind::CapturePicker {
        close_capture_picker(app);
        return Ok(());
    }
    if let Some(window) = app.get_webview_window(kind.label()) {
        window.destroy().map_err(|error| error.to_string())?;
    }
    Ok(())
}

/// Open a window and pass an extra query string (for `permission-accessory`).
pub fn open_with_query(
    app: &AppHandle,
    kind: WindowKind,
    extra_query: Option<&str>,
) -> Result<WindowInfo, String> {
    if let Some(window) = app.get_webview_window(kind.label()) {
        show_existing(&window, true)?;
        return Ok(window_info(kind, &window));
    }
    create_window(app, kind, extra_query).map(|window| window_info(kind, &window))
}

fn create_window(
    app: &AppHandle,
    kind: WindowKind,
    extra_query: Option<&str>,
) -> Result<WebviewWindow, String> {
    create_window_with_visibility(app, kind, extra_query, true)
}

fn create_window_with_visibility(
    app: &AppHandle,
    kind: WindowKind,
    extra_query: Option<&str>,
    show: bool,
) -> Result<WebviewWindow, String> {
    hide_hud_for(app, kind);
    let monitor = primary_monitor(app)?;
    let work = work_area(&monitor);
    let display = display_area(&monitor);
    let area = match kind {
        WindowKind::Editor => geometry::editor(work),
        WindowKind::HudOverlay => geometry::hud_overlay(work),
        WindowKind::SourceSelector => geometry::source_selector(work),
        WindowKind::Countdown => geometry::countdown(work),
        WindowKind::UpdateToast => geometry::update_toast(work),
        WindowKind::Onboarding => geometry::onboarding(work),
        WindowKind::OnboardingIntro => geometry::onboarding_intro(display),
        WindowKind::PermissionAccessory => {
            let owner = app
                .get_webview_window(WindowKind::Onboarding.label())
                .and_then(|window| window.outer_position().ok())
                .map(|position| Area::new(position.x as f64, position.y as f64, 850.0, 850.0))
                .unwrap_or(geometry::centered(work, 850.0, 850.0));
            geometry::permission_accessory(owner, work)
        }
        WindowKind::CapturePicker => display,
    };
    let placement = Placement::from_area(area, &monitor);

    let url = build_url(kind, extra_query);
    let mut builder = WebviewWindowBuilder::new(app, kind.label(), WebviewUrl::App(url.into()))
        .title(kind.title())
        .decorations(kind.decorations())
        .resizable(true)
        .background_throttling(tauri::utils::config::BackgroundThrottlingPolicy::Disabled)
        .transparent(kind.transparent())
        .always_on_top(kind.always_on_top())
        .skip_taskbar(kind.skip_taskbar())
        .shadow(false)
        .visible(show)
        .position(placement.logical_x(), placement.logical_y())
        .inner_size(placement.logical_width(), placement.logical_height());

    #[cfg(target_os = "windows")]
    {
        // Grant camera/microphone access without a native prompt and let the
        // onboarding media autoplay. WebView2 otherwise denies both silently.
        builder = builder.additional_browser_args(
            "--use-fake-ui-for-media-stream --autoplay-policy=no-user-gesture-required --disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection",
        );
    }

    match kind {
        WindowKind::Editor => {
            builder = builder
                .maximized(true)
                .min_inner_size(
                    geometry::EDITOR_MIN_WIDTH / placement.scale_factor,
                    geometry::EDITOR_MIN_HEIGHT / placement.scale_factor,
                )
                .background_color(tauri::utils::config::Color(0, 0, 0, 255));
        }
        WindowKind::Onboarding => {
            let minimum = geometry::ONBOARDING_MIN_SIDE / placement.scale_factor;
            builder = builder
                .min_inner_size(minimum, minimum)
                .background_color(tauri::utils::config::Color(17, 18, 20, 255));
        }
        WindowKind::SourceSelector => {
            builder = builder
                .min_inner_size(
                    320.0 / placement.scale_factor,
                    geometry::SOURCE_SELECTOR_MIN_HEIGHT / placement.scale_factor,
                )
                .max_inner_size(
                    1200.0 / placement.scale_factor,
                    geometry::SOURCE_SELECTOR_MAX_HEIGHT / placement.scale_factor,
                )
                .background_color(tauri::utils::config::Color(0, 0, 0, 0));
        }
        WindowKind::OnboardingIntro | WindowKind::PermissionAccessory => {
            builder = builder.focusable(false);
        }
        _ => {
            builder = builder.background_color(tauri::utils::config::Color(0, 0, 0, 0));
        }
    }

    let window = builder.build().map_err(|error| error.to_string())?;
    let _ = window.set_decorations(false);
    if !kind.resizable() {
        let _ = window.set_resizable(false);
    }
    strip_native_frame(&window);
    if kind == WindowKind::HudOverlay {
        window
            .set_ignore_cursor_events(true)
            .map_err(|error| error.to_string())?;
    }

    let focus = !matches!(
        kind,
        WindowKind::HudOverlay | WindowKind::OnboardingIntro | WindowKind::PermissionAccessory
    );
    if show {
        window.show().map_err(|error| error.to_string())?;
        let _ = window.set_decorations(false);
        if !kind.resizable() {
            let _ = window.set_resizable(false);
        }
        strip_native_frame(&window);
        if focus {
            window.set_focus().map_err(|error| error.to_string())?;
        }
        if let Some(radius) = region_radius(kind) {
            apply_window_region(&window, radius);
            let resize_window = window.clone();
            window.on_window_event(move |event| {
                if matches!(event, WindowEvent::Resized(_) | WindowEvent::Focused(false)) {
                    apply_window_region(&resize_window, radius);
                }
            });
            let delayed_window = window.clone();
            std::thread::spawn(move || {
                std::thread::sleep(std::time::Duration::from_millis(150));
                apply_window_region(&delayed_window, radius);
            });
        }
    }

    if kind == WindowKind::HudOverlay {
        crate::hud_hit_test::start(app.clone());
    }

    Ok(window)
}

fn capture_picker_label(index: usize) -> String {
    format!("{}-{index}", WindowKind::CapturePicker.slug())
}

pub fn open_capture_picker(app: &AppHandle) -> Result<Vec<WindowInfo>, String> {
    hide_hud_for(app, WindowKind::CapturePicker);
    close_capture_picker(app);

    let monitors = app
        .available_monitors()
        .map_err(|error| error.to_string())?;
    if monitors.is_empty() {
        return Err("No display is available".to_string());
    }

    let cursor = app.cursor_position().ok();
    let cursor_monitor = cursor.as_ref().and_then(|position| {
        app.monitor_from_point(position.x, position.y)
            .ok()
            .flatten()
    });
    let cursor_name = cursor_monitor
        .as_ref()
        .and_then(|monitor| monitor.name().cloned());

    // The picker on the cursor's display is created last so it ends up on top.
    let mut ordered: Vec<&Monitor> = monitors.iter().collect();
    if let Some(name) = cursor_name.as_ref() {
        ordered.sort_by_key(|monitor| monitor.name() == Some(name));
    }

    let mut windows = Vec::new();
    for (index, monitor) in ordered.into_iter().enumerate() {
        let display = display_area(monitor);
        let placement = Placement::from_area(geometry::capture_picker(display), monitor);
        let label = capture_picker_label(index);
        let window = WebviewWindowBuilder::new(
            app,
            &label,
            WebviewUrl::App(build_url(WindowKind::CapturePicker, None).into()),
        )
        .title(WindowKind::CapturePicker.title())
        .decorations(false)
        .resizable(true)
        .background_throttling(tauri::utils::config::BackgroundThrottlingPolicy::Disabled)
        .transparent(true)
        .always_on_top(true)
        .skip_taskbar(true)
        .shadow(false)
        .visible(false)
        .position(placement.logical_x(), placement.logical_y())
        .inner_size(placement.logical_width(), placement.logical_height())
        .background_color(tauri::utils::config::Color(0, 0, 0, 0))
        .build()
        .map_err(|error| error.to_string())?;
        let _ = window.set_decorations(false);
        let _ = window.set_resizable(false);
        strip_native_frame(&window);
        window.show().map_err(|error| error.to_string())?;
        windows.push(WindowInfo {
            kind: WindowKind::CapturePicker,
            label,
            visible: true,
        });
    }

    Ok(windows)
}

pub fn close_capture_picker(app: &AppHandle) {
    let labels: Vec<String> = app
        .webview_windows()
        .keys()
        .filter(|label| label.starts_with(&format!("{}-", WindowKind::CapturePicker.slug())))
        .cloned()
        .collect();
    for label in labels {
        if let Some(window) = app.get_webview_window(&label) {
            let _ = window.close();
        }
    }
}

/// Show the HUD after the logo reveal and close the intro backdrop.
pub fn finish_onboarding_intro(app: &AppHandle) -> Result<(), String> {
    close(app, WindowKind::OnboardingIntro)?;
    show_hud(app)?;
    let _ = app.emit("recordly://intro-finished", ());
    Ok(())
}

/// Startup path: HUD hidden behind the logo reveal, intro on top.
pub fn bootstrap(app: &AppHandle) -> Result<(), String> {
    if std::env::var_os("RECORDLY_OPEN_EDITOR").is_some() {
        open(app, WindowKind::Editor)?;
        return Ok(());
    }
    let hud = match app.get_webview_window(WindowKind::HudOverlay.label()) {
        Some(window) => window,
        None => create_window_with_visibility(app, WindowKind::HudOverlay, None, false)?,
    };
    let _ = hud.hide();
    let hud_for_hide = hud.clone();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(250));
        let _ = hud_for_hide.hide();
    });

    create_window_with_visibility(app, WindowKind::OnboardingIntro, None, false)?;

    let handle = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(8000));
        let _ = finish_onboarding_intro(&handle);
    });

    Ok(())
}

pub fn note_recording_owner_lost(app: &AppHandle) {
    if let Some(state) = app.try_state::<AppState>() {
        if state.recording.swap(false, Ordering::SeqCst) {
            let _ = app.emit("recordly://recording-owner-lost", ());
            crate::tray::refresh(app, false, &state);
        }
    }
}

/// Snapshot used by diagnostics and tests.
pub fn list(app: &AppHandle) -> Vec<WindowInfo> {
    let mut windows: Vec<WindowInfo> = app
        .webview_windows()
        .iter()
        .filter_map(|(label, window)| {
            let kind = kind_for_label(label)?;
            Some(window_info(kind, window))
        })
        .collect();
    windows.sort_by(|a, b| a.label.cmp(&b.label));
    windows
}

pub fn monitor_list(app: &AppHandle) -> Result<Vec<MonitorInfo>, String> {
    let primary = app.primary_monitor().map_err(|error| error.to_string())?;
    let primary_name = primary.as_ref().and_then(|monitor| monitor.name().cloned());
    let mut monitors: Vec<MonitorInfo> = app
        .available_monitors()
        .map_err(|error| error.to_string())?
        .iter()
        .map(|monitor| {
            let is_primary = match (&primary_name, monitor.name()) {
                (Some(primary), Some(name)) => primary == name,
                _ => false,
            };
            monitor_info(monitor, is_primary)
        })
        .collect();
    monitors.sort_by(|a, b| a.x.total_cmp(&b.x));
    Ok(monitors)
}

/// Store the interactive rectangles reported by the HUD renderer.
pub fn set_hud_regions(state: &State<AppState>, regions: Vec<crate::state::HudRegion>) {
    if let Ok(mut stored) = state.hud_regions.lock() {
        *stored = regions;
    }
}
