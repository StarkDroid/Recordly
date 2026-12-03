//! Pure geometry for every Recordly window.
//!
//! The reference app computes these rectangles in Electron physical pixels.
//! Keeping the math here makes the window manager testable without starting
//! Tauri, and keeps the parity numbers in one place.

/// A rectangle in physical pixels.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Area {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

impl Area {
    pub const fn new(x: f64, y: f64, width: f64, height: f64) -> Self {
        Self {
            x,
            y,
            width,
            height,
        }
    }

    pub fn right(self) -> f64 {
        self.x + self.width
    }

    pub fn bottom(self) -> f64 {
        self.y + self.height
    }

    pub fn clamp_inside(self, container: Area) -> Self {
        let width = self.width.min(container.width);
        let height = self.height.min(container.height);
        Self {
            x: self.x.clamp(container.x, container.right() - width),
            y: self.y.clamp(container.y, container.bottom() - height),
            width,
            height,
        }
    }
}

pub const SOURCE_SELECTOR_WIDTH: f64 = 620.0;
pub const SOURCE_SELECTOR_HEIGHT: f64 = 640.0;
pub const SOURCE_SELECTOR_MIN_HEIGHT: f64 = 420.0;
pub const SOURCE_SELECTOR_MAX_HEIGHT: f64 = 760.0;

pub const COUNTDOWN_SIZE: f64 = 200.0;

pub const UPDATE_TOAST_WIDTH: f64 = 420.0;
pub const UPDATE_TOAST_HEIGHT: f64 = 236.0;
pub const UPDATE_TOAST_EDGE_MARGIN: f64 = 16.0;

pub const ONBOARDING_HEIGHT_RATIO: f64 = 0.85;
pub const ONBOARDING_MIN_SIDE: f64 = 360.0;

pub const PERMISSION_ACCESSORY_WIDTH: f64 = 368.0;
pub const PERMISSION_ACCESSORY_HEIGHT: f64 = 264.0;
pub const PERMISSION_ACCESSORY_GAP: f64 = 8.0;

pub const EDITOR_MIN_WIDTH: f64 = 800.0;
pub const EDITOR_MIN_HEIGHT: f64 = 600.0;

/// The editor fills the primary work area.
pub fn editor(work_area: Area) -> Area {
    work_area
}

/// The HUD overlay is a full-work-area transparent window. Interactive regions
/// are reported by the renderer; everything else is click-through.
pub fn hud_overlay(work_area: Area) -> Area {
    work_area
}

pub fn centered(work_area: Area, width: f64, height: f64) -> Area {
    let width = width.min(work_area.width);
    let height = height.min(work_area.height);
    Area {
        x: (work_area.x + (work_area.width - width) / 2.0).round(),
        y: (work_area.y + (work_area.height - height) / 2.0).round(),
        width,
        height,
    }
}

pub fn source_selector(work_area: Area) -> Area {
    centered(work_area, SOURCE_SELECTOR_WIDTH, SOURCE_SELECTOR_HEIGHT)
}

pub fn countdown(work_area: Area) -> Area {
    centered(work_area, COUNTDOWN_SIZE, COUNTDOWN_SIZE)
}

/// Bottom-center, `UPDATE_TOAST_EDGE_MARGIN` above the work area bottom.
pub fn update_toast(work_area: Area) -> Area {
    Area {
        x: (work_area.x + (work_area.width - UPDATE_TOAST_WIDTH) / 2.0).round(),
        y: work_area.bottom() - UPDATE_TOAST_HEIGHT - UPDATE_TOAST_EDGE_MARGIN,
        width: UPDATE_TOAST_WIDTH.min(work_area.width),
        height: UPDATE_TOAST_HEIGHT.min(work_area.height),
    }
}

/// Square onboarding window, 85% of the work-area height, centered.
pub fn onboarding(work_area: Area) -> Area {
    let side = work_area
        .width
        .min((work_area.height * ONBOARDING_HEIGHT_RATIO).round())
        .max(ONBOARDING_MIN_SIDE.min(work_area.width));
    centered(work_area, side, side)
}

/// The intro backdrop covers the whole display, menu bar included.
pub fn onboarding_intro(display: Area) -> Area {
    display
}

/// A capture picker covers one display exactly.
pub fn capture_picker(display: Area) -> Area {
    display
}

/// Permission callouts sit next to their owner and stay on screen.
pub fn permission_accessory(owner: Area, work_area: Area) -> Area {
    let preferred = Area {
        x: owner.right() - PERMISSION_ACCESSORY_WIDTH,
        y: owner.y + PERMISSION_ACCESSORY_GAP,
        width: PERMISSION_ACCESSORY_WIDTH,
        height: PERMISSION_ACCESSORY_HEIGHT,
    };
    preferred.clamp_inside(work_area)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn work_area() -> Area {
        Area::new(0.0, 0.0, 1920.0, 1040.0)
    }

    #[test]
    fn editor_fills_the_work_area() {
        assert_eq!(editor(work_area()), work_area());
        assert_eq!(hud_overlay(work_area()), work_area());
    }

    #[test]
    fn source_selector_is_centered_and_bounded() {
        let area = source_selector(work_area());
        assert_eq!(area.width, SOURCE_SELECTOR_WIDTH);
        assert_eq!(area.height, SOURCE_SELECTOR_HEIGHT);
        assert_eq!(area.x, 650.0);
        assert_eq!(area.y, 200.0);

        let small = source_selector(Area::new(0.0, 0.0, 500.0, 300.0));
        assert_eq!(small.width, 500.0);
        assert_eq!(small.height, 300.0);
        assert_eq!(small.x, 0.0);
        assert_eq!(small.y, 0.0);
    }

    #[test]
    fn countdown_is_two_hundred_square() {
        let area = countdown(work_area());
        assert_eq!(area.width, COUNTDOWN_SIZE);
        assert_eq!(area.height, COUNTDOWN_SIZE);
        assert_eq!(area.x, 860.0);
        assert_eq!(area.y, 420.0);
    }

    #[test]
    fn update_toast_sits_above_the_bottom_edge() {
        let area = update_toast(work_area());
        assert_eq!(area.width, UPDATE_TOAST_WIDTH);
        assert_eq!(area.height, UPDATE_TOAST_HEIGHT);
        assert_eq!(area.x, 750.0);
        assert_eq!(area.y, 1040.0 - 236.0 - 16.0);
    }

    #[test]
    fn onboarding_is_a_square_at_eighty_five_percent() {
        let area = onboarding(work_area());
        assert_eq!(area.width, area.height);
        assert_eq!(area.height, 884.0);
        assert_eq!(area.x, (1920.0f64 - 884.0) / 2.0);
        assert_eq!(area.y, (1040.0f64 - 884.0) / 2.0);
    }

    #[test]
    fn onboarding_stays_at_least_the_minimum_side() {
        let area = onboarding(Area::new(0.0, 0.0, 1920.0, 700.0));
        assert_eq!(area.height, 595.0);
        let tiny = onboarding(Area::new(0.0, 0.0, 320.0, 200.0));
        assert_eq!(tiny.width, 320.0);
        assert_eq!(tiny.height, 200.0);
    }

    #[test]
    fn intro_and_capture_picker_cover_the_display() {
        let display = Area::new(1920.0, 0.0, 2560.0, 1440.0);
        assert_eq!(onboarding_intro(display), display);
        assert_eq!(capture_picker(display), display);
    }

    #[test]
    fn permission_accessory_follows_the_owner_and_clamps() {
        let owner = Area::new(400.0, 300.0, 850.0, 850.0);
        let area = permission_accessory(owner, work_area());
        assert_eq!(area.width, PERMISSION_ACCESSORY_WIDTH);
        assert_eq!(area.height, PERMISSION_ACCESSORY_HEIGHT);
        assert_eq!(area.x, 400.0 + 850.0 - 368.0);
        assert_eq!(area.y, 308.0);

        let bottom_owner = Area::new(0.0, 1000.0, 400.0, 100.0);
        let clamped = permission_accessory(bottom_owner, work_area());
        assert_eq!(clamped.y, 1040.0 - PERMISSION_ACCESSORY_HEIGHT);
    }
}
