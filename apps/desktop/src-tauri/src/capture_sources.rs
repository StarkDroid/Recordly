//! Windows capture-source discovery for the source selector.
//!
//! Displays come from Tauri's monitor list. Top-level windows and their
//! thumbnails come from Win32. The capture pipeline will replace the thumbnail
//! path with Windows Graphics Capture, but the selector contract stays the
//! same.

use std::io::Cursor;

use base64::{engine::general_purpose::STANDARD, Engine};
use serde::Serialize;
use tauri::AppHandle;

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CaptureSource {
    pub id: String,
    pub name: String,
    pub kind: &'static str,
    pub thumbnail: Option<String>,
    pub display_id: Option<String>,
    pub app_name: Option<String>,
}

pub fn discover(app: &AppHandle) -> Vec<CaptureSource> {
    let mut sources = displays(app);
    sources.extend(windows());
    sources
}

#[cfg(target_os = "windows")]
fn displays(app: &AppHandle) -> Vec<CaptureSource> {
    let primary = app
        .primary_monitor()
        .ok()
        .flatten()
        .and_then(|monitor| monitor.name().cloned());
    let Ok(monitors) = app.available_monitors() else {
        return Vec::new();
    };

    monitors
        .iter()
        .enumerate()
        .map(|(index, monitor)| {
            let is_primary = match (&primary, monitor.name()) {
                (Some(name), Some(monitor_name)) => name == monitor_name,
                _ => index == 0,
            };
            let name = if is_primary {
                "Built-in Display".to_string()
            } else {
                format!("Display {}", index + 1)
            };
            let position = monitor.position();
            let size = monitor.size();
            let thumbnail = capture_screen_rect(
                position.x,
                position.y,
                size.width as i32,
                size.height as i32,
            )
            .and_then(thumbnail_data_url);
            CaptureSource {
                id: format!("screen:{index}"),
                name,
                kind: "screen",
                thumbnail,
                display_id: Some(index.to_string()),
                app_name: None,
            }
        })
        .collect()
}

#[cfg(not(target_os = "windows"))]
fn displays(_app: &AppHandle) -> Vec<CaptureSource> {
    Vec::new()
}

#[cfg(not(target_os = "windows"))]
fn windows() -> Vec<CaptureSource> {
    Vec::new()
}

#[cfg(target_os = "windows")]
fn windows() -> Vec<CaptureSource> {
    use windows::core::BOOL;
    use windows::Win32::Foundation::{HWND, LPARAM};
    use windows::Win32::Graphics::Dwm::{DwmGetWindowAttribute, DWMWA_CLOAKED};
    use windows::Win32::UI::WindowsAndMessaging::{
        EnumWindows, GetWindowLongW, GetWindowRect, GetWindowTextLengthW, GetWindowTextW,
        GetWindowThreadProcessId, IsWindowVisible, GWL_EXSTYLE, WS_EX_TOOLWINDOW,
    };

    unsafe extern "system" fn collect(hwnd: HWND, lparam: LPARAM) -> BOOL {
        let handles = &mut *(lparam.0 as *mut Vec<HWND>);
        if IsWindowVisible(hwnd).as_bool() {
            handles.push(hwnd);
        }
        BOOL(1)
    }

    let mut handles: Vec<HWND> = Vec::new();
    unsafe {
        let _ = EnumWindows(Some(collect), LPARAM(&mut handles as *mut _ as isize));
    }

    let mut sources = Vec::new();
    for hwnd in handles {
        unsafe {
            if GetWindowLongW(hwnd, GWL_EXSTYLE) & WS_EX_TOOLWINDOW.0 as i32 != 0 {
                continue;
            }
            let mut cloaked = 0u32;
            if DwmGetWindowAttribute(
                hwnd,
                DWMWA_CLOAKED,
                &mut cloaked as *mut _ as *mut _,
                std::mem::size_of::<u32>() as u32,
            )
            .is_ok()
                && cloaked != 0
            {
                continue;
            }

            let length = GetWindowTextLengthW(hwnd);
            if length <= 1 {
                continue;
            }
            let mut buffer = vec![0u16; length as usize + 1];
            let read = GetWindowTextW(hwnd, &mut buffer);
            if read <= 0 {
                continue;
            }
            let name = String::from_utf16_lossy(&buffer[..read as usize]);
            let mut pid = 0u32;
            GetWindowThreadProcessId(hwnd, Some(&mut pid));
            if pid == std::process::id() && name == "Recordly" {
                continue;
            }
            let mut rect = windows::Win32::Foundation::RECT::default();
            if GetWindowRect(hwnd, &mut rect).is_err() {
                continue;
            }
            let width = rect.right - rect.left;
            let height = rect.bottom - rect.top;
            if width < 80 || height < 60 {
                continue;
            }
            if matches!(
                name.as_str(),
                "Program Manager" | "Windows Input Experience"
            ) {
                continue;
            }
            let thumbnail = capture_window_rect(hwnd, width, height).and_then(thumbnail_data_url);
            sources.push(CaptureSource {
                id: format!("window:{}", hwnd.0 as usize),
                name,
                kind: "window",
                thumbnail,
                display_id: None,
                app_name: None,
            });
        }
    }

    sources.sort_by(|a, b| a.name.cmp(&b.name));
    sources.truncate(24);
    sources
}

fn thumbnail_data_url(image: image::RgbaImage) -> Option<String> {
    let encoded = if image.width() > 320 || image.height() > 180 {
        image::imageops::resize(&image, 320, 180, image::imageops::FilterType::Triangle)
    } else {
        image
    };
    let mut cursor = Cursor::new(Vec::new());
    encoded
        .write_to(&mut cursor, image::ImageFormat::Png)
        .ok()?;
    Some(format!(
        "data:image/png;base64,{}",
        STANDARD.encode(cursor.into_inner())
    ))
}

#[cfg(target_os = "windows")]
fn capture_screen_rect(x: i32, y: i32, width: i32, height: i32) -> Option<image::RgbaImage> {
    use windows::Win32::Graphics::Gdi::GetDC;
    unsafe {
        let screen = GetDC(None);
        if screen.0.is_null() {
            return None;
        }
        let result = capture_from_dc(screen, x, y, width, height, None);
        windows::Win32::Graphics::Gdi::ReleaseDC(None, screen);
        result
    }
}

#[cfg(target_os = "windows")]
fn capture_window_rect(
    hwnd: windows::Win32::Foundation::HWND,
    width: i32,
    height: i32,
) -> Option<image::RgbaImage> {
    use windows::Win32::Graphics::Gdi::GetWindowDC;
    unsafe {
        let dc = GetWindowDC(Some(hwnd));
        if dc.0.is_null() {
            return None;
        }
        let result = capture_from_dc(dc, 0, 0, width, height, Some(hwnd));
        windows::Win32::Graphics::Gdi::ReleaseDC(Some(hwnd), dc);
        result
    }
}

#[cfg(target_os = "windows")]
fn capture_from_dc(
    source: windows::Win32::Graphics::Gdi::HDC,
    x: i32,
    y: i32,
    width: i32,
    height: i32,
    print_window: Option<windows::Win32::Foundation::HWND>,
) -> Option<image::RgbaImage> {
    use windows::Win32::Graphics::Gdi::{
        BitBlt, CreateCompatibleBitmap, CreateCompatibleDC, DeleteDC, DeleteObject, GetDIBits,
        SelectObject, BITMAPINFO, BITMAPINFOHEADER, BI_RGB, DIB_RGB_COLORS, HGDIOBJ, SRCCOPY,
    };
    use windows::Win32::Storage::Xps::{PrintWindow, PRINT_WINDOW_FLAGS};

    if width <= 0 || height <= 0 {
        return None;
    }

    unsafe {
        let memory = CreateCompatibleDC(Some(source));
        if memory.0.is_null() {
            return None;
        }
        let bitmap = CreateCompatibleBitmap(source, width, height);
        if bitmap.0.is_null() {
            let _ = DeleteDC(memory);
            return None;
        }
        let previous = SelectObject(memory, HGDIOBJ(bitmap.0));
        let copied = if let Some(hwnd) = print_window {
            PrintWindow(hwnd, memory, PRINT_WINDOW_FLAGS(2)).as_bool()
        } else {
            BitBlt(memory, 0, 0, width, height, Some(source), x, y, SRCCOPY).is_ok()
        };

        let mut pixels = Vec::new();
        if copied {
            let mut info = BITMAPINFO {
                bmiHeader: BITMAPINFOHEADER {
                    biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                    biWidth: width,
                    biHeight: -height,
                    biPlanes: 1,
                    biBitCount: 32,
                    biCompression: BI_RGB.0,
                    ..Default::default()
                },
                ..Default::default()
            };
            pixels.resize((width * height * 4) as usize, 0);
            let rows = GetDIBits(
                memory,
                bitmap,
                0,
                height as u32,
                Some(pixels.as_mut_ptr() as *mut _),
                &mut info,
                DIB_RGB_COLORS,
            );
            if rows == 0 {
                pixels.clear();
            }
        }

        SelectObject(memory, previous);
        let _ = DeleteObject(HGDIOBJ(bitmap.0));
        let _ = DeleteDC(memory);

        if pixels.is_empty() {
            return None;
        }
        for pixel in pixels.chunks_exact_mut(4) {
            pixel.swap(0, 2);
            pixel[3] = 255;
        }
        image::RgbaImage::from_raw(width as u32, height as u32, pixels)
    }
}
