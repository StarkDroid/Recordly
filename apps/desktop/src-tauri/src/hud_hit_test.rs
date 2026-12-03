//! HUD click-through handling.
//!
//! The HUD covers the whole work area but only the bar, popovers and webcam
//! preview should take clicks. The renderer reports those rectangles; a small
//! cursor watcher toggles `ignore_cursor_events` as the pointer enters or
//! leaves them. This mirrors the reference app's `setIgnoreMouseEvents`
//! forwarding without Electron.

use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

use tauri::{AppHandle, Manager, PhysicalPosition};

use crate::state::HudRegion;

static STARTED: AtomicBool = AtomicBool::new(false);

const POLL_INTERVAL: Duration = Duration::from_millis(40);

pub fn contains(
    regions: &[HudRegion],
    cursor: PhysicalPosition<f64>,
    origin: PhysicalPosition<i32>,
    scale_factor: f64,
) -> bool {
    let x = cursor.x - origin.x as f64;
    let y = cursor.y - origin.y as f64;
    regions.iter().any(|region| {
        let left = region.x * scale_factor;
        let top = region.y * scale_factor;
        x >= left
            && x < left + region.width * scale_factor
            && y >= top
            && y < top + region.height * scale_factor
    })
}

pub fn start(app: AppHandle) {
    if STARTED.swap(true, Ordering::SeqCst) {
        return;
    }

    std::thread::spawn(move || loop {
        std::thread::sleep(POLL_INTERVAL);
        sync(&app);
    });
}

/// Re-evaluate the cursor against the last reported regions. Called by the
/// watcher and immediately when the renderer reports a layout change.
pub fn sync(app: &AppHandle) {
    let Some(window) =
        app.get_webview_window(crate::window_manager::WindowKind::HudOverlay.label())
    else {
        return;
    };
    if !window.is_visible().unwrap_or(false) {
        return;
    }

    let (Ok(cursor), Ok(origin), Ok(scale_factor)) = (
        app.cursor_position(),
        window.outer_position(),
        window.scale_factor(),
    ) else {
        return;
    };

    let state = app.state::<crate::state::AppState>();
    let inside = {
        let regions = match state.hud_regions.lock() {
            Ok(regions) => regions,
            Err(_) => return,
        };
        contains(&regions, cursor, origin, scale_factor)
    };

    let was_inside = state.hud_interactive.swap(inside, Ordering::SeqCst);
    if was_inside != inside {
        let _ = window.set_ignore_cursor_events(!inside);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn hit_testing_uses_logical_regions() {
        let regions = [HudRegion {
            x: 100.0,
            y: 50.0,
            width: 80.0,
            height: 40.0,
        }];
        let origin = PhysicalPosition::new(0, 0);
        assert!(contains(
            &regions,
            PhysicalPosition::new(100.0, 50.0),
            origin,
            1.0
        ));
        assert!(contains(
            &regions,
            PhysicalPosition::new(179.0, 89.0),
            origin,
            1.0
        ));
        assert!(!contains(
            &regions,
            PhysicalPosition::new(180.0, 50.0),
            origin,
            1.0
        ));
        assert!(!contains(
            &regions,
            PhysicalPosition::new(99.0, 50.0),
            origin,
            1.0
        ));
    }

    #[test]
    fn hit_testing_scales_with_the_display() {
        let regions = [HudRegion {
            x: 10.0,
            y: 10.0,
            width: 10.0,
            height: 10.0,
        }];
        let origin = PhysicalPosition::new(200, 100);
        assert!(contains(
            &regions,
            PhysicalPosition::new(220.0, 120.0),
            origin,
            2.0
        ));
        assert!(!contains(
            &regions,
            PhysicalPosition::new(240.0, 120.0),
            origin,
            2.0
        ));
    }
}
