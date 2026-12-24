import type { CropRegion, CursorTelemetryPoint, ZoomFocus } from "../types";
import { interpolateCursorPosition } from "./cursorPosition";
import { projectCursorPositionToViewport } from "./cursorViewport";
import { clampFocusToBounds, clampFocusToScale, type FocusBounds } from "./focusUtils";

/**
 * Cursor-follow camera.
 *
 * Keeps a persistent camera center while zoomed in. The camera only recenters
 * after the cursor leaves an inner safe zone within the current zoomed view,
 * shifting just enough to bring the cursor back inside that zone.
 */

/** Default snap ratio for manual zoom regions */
export const SNAP_TO_EDGES_RATIO_MANUAL = 0.25;
/** Snap ratio for system/auto zoom regions */
export const SNAP_TO_EDGES_RATIO_AUTO = 0.25;

export interface CursorFollowCameraState {
	/** Crop used by the persisted focus, which is in viewport coordinates. */
	sourceCrop?: CropRegion;
	/** Whether the state has been initialized with a starting position */
	initialized: boolean;
	/** Time of last update in ms (video time, not wall clock) */
	lastTimeMs: number;
	/** Current camera focus while zoomed */
	focusX: number;
	/** Current camera focus while zoomed */
	focusY: number;
	/** Whether the camera was active (zoomed) on the previous frame */
	wasZoomed: boolean;
	/** Whether the zoom reached full strength (≈1) — used to detect zoom-out */
	reachedFullZoom: boolean;
	/** Frozen focus when zooming out (camera holds position) */
	frozenFocusX: number;
	frozenFocusY: number;
}

export interface CursorFollowConfig {
	/** Shared envelope phase, including shallow zooms that never reach full strength. */
	zoomingOut?: boolean;
	/**
	 * snapToEdgesRatio — how much of the screen edge pins the camera.
	 * 0.25 for manual zooms, 0.25 for auto/system zooms.
	 */
	snapToEdgesRatio: number;
	sourceCrop?: CropRegion;
	/** Bounds that keep the camera window inside the video content. */
	focusBounds?: FocusBounds;
	/** Keep the pointer centered instead of only recentering after a safe zone. */
	lockToCenter?: boolean;
	/** Track the recorded caret instead of the pointer (typing zooms). */
	followTyping?: boolean;
}

export const DEFAULT_CURSOR_FOLLOW_CONFIG: CursorFollowConfig = {
	snapToEdgesRatio: SNAP_TO_EDGES_RATIO_AUTO,
};

export function createCursorFollowCameraState(): CursorFollowCameraState {
	return {
		initialized: false,
		lastTimeMs: 0,
		focusX: 0.5,
		focusY: 0.5,
		wasZoomed: false,
		reachedFullZoom: false,
		frozenFocusX: 0.5,
		frozenFocusY: 0.5,
	};
}

export function resetCursorFollowCamera(state: CursorFollowCameraState): void {
	state.sourceCrop = undefined;
	state.initialized = false;
	state.lastTimeMs = 0;
	state.focusX = 0.5;
	state.focusY = 0.5;
	state.wasZoomed = false;
	state.reachedFullZoom = false;
	state.frozenFocusX = 0.5;
	state.frozenFocusY = 0.5;
}

const typingFocusCache = new WeakMap<readonly CursorTelemetryPoint[], CursorTelemetryPoint[]>();

function getTypingFocusSamples(samples: readonly CursorTelemetryPoint[]) {
	let typing = typingFocusCache.get(samples);
	if (!typing) {
		typing = samples.filter(
			(sample) => sample.interactionType === "typing" && sample.typingFocus,
		);
		typingFocusCache.set(samples, typing);
	}

	return typing;
}

/**
 * Caret location at a media time: the last typing sample, or the first one
 * during the lead-in before typing starts. The whole burst resolves to the
 * latest caret so the camera holds the text through a pause until zoom-out.
 */
export function resolveTypingFocus(
	samples: CursorTelemetryPoint[],
	timeMs: number,
): ZoomFocus | null {
	const typing = getTypingFocusSamples(samples);
	if (typing.length === 0) {
		return null;
	}

	let lo = 0;
	let hi = typing.length;
	while (lo < hi) {
		const mid = (lo + hi) >>> 1;
		if (typing[mid].timeMs <= timeMs) lo = mid + 1;
		else hi = mid;
	}

	const focus = typing[Math.max(0, lo - 1)].typingFocus;
	return focus ? { cx: focus.cx, cy: focus.cy } : null;
}

function clampSafeZoneRatio(ratio: number) {
	if (!Number.isFinite(ratio)) {
		return SNAP_TO_EDGES_RATIO_AUTO;
	}

	return Math.max(0, Math.min(0.49, ratio));
}

function getVisibleHalfSpan(zoomScale: number) {
	return 1 / (2 * Math.max(1, zoomScale));
}

function recenterFocusWhenCursorLeavesSafeZone(
	currentFocus: ZoomFocus,
	cursorFocus: ZoomFocus,
	zoomScale: number,
	safeZoneRatio: number,
	focusBounds?: FocusBounds,
): ZoomFocus {
	const halfSpan = getVisibleHalfSpan(zoomScale);
	const visibleSpan = halfSpan * 2;
	const safeZoneInset = visibleSpan * clampSafeZoneRatio(safeZoneRatio);

	const safeLeft = currentFocus.cx - halfSpan + safeZoneInset;
	const safeRight = currentFocus.cx + halfSpan - safeZoneInset;
	const safeTop = currentFocus.cy - halfSpan + safeZoneInset;
	const safeBottom = currentFocus.cy + halfSpan - safeZoneInset;

	let nextFocusX = currentFocus.cx;
	let nextFocusY = currentFocus.cy;

	if (cursorFocus.cx < safeLeft) {
		nextFocusX = cursorFocus.cx;
	} else if (cursorFocus.cx > safeRight) {
		nextFocusX = cursorFocus.cx;
	}

	if (cursorFocus.cy < safeTop) {
		nextFocusY = cursorFocus.cy;
	} else if (cursorFocus.cy > safeBottom) {
		nextFocusY = cursorFocus.cy;
	}

	const next = { cx: nextFocusX, cy: nextFocusY };
	return focusBounds ? clampFocusToBounds(next, focusBounds) : clampFocusToScale(next, zoomScale);
}

/**
 * Cursor follow: target focus computation.
 *
 * Computes the desired camera focus point based on a persistent camera center
 * and an inner safe zone. The zoom transition layer handles smooth
 * interpolation toward the returned focus.
 *
 * @returns The target focus point for this frame (normalized 0-1).
 */
export function computeCursorFollowFocus(
	state: CursorFollowCameraState,
	cursorSamples: CursorTelemetryPoint[],
	timeMs: number,
	zoomScale: number,
	zoomStrength: number,
	regionFocus: ZoomFocus,
	config: CursorFollowConfig = DEFAULT_CURSOR_FOLLOW_CONFIG,
): ZoomFocus {
	const bounds = config.focusBounds;
	const clampFocus = (focus: ZoomFocus) =>
		bounds ? clampFocusToBounds(focus, bounds) : clampFocusToScale(focus, zoomScale);
	const clampedRegionFocus = clampFocus(regionFocus);
	const crop = config.sourceCrop ?? { x: 0, y: 0, width: 1, height: 1 };
	const previousCrop = state.sourceCrop ?? { x: 0, y: 0, width: 1, height: 1 };
	if (
		crop.x !== previousCrop.x ||
		crop.y !== previousCrop.y ||
		crop.width !== previousCrop.width ||
		crop.height !== previousCrop.height
	) {
		resetCursorFollowCamera(state);
	}
	state.sourceCrop = { ...crop };

	// Even the first faint entrance frame must aim at the live cursor. Seeding
	// the springs with the saved focus here makes the visible zoom course-correct.
	if (zoomStrength <= 0) {
		if (state.wasZoomed) {
			state.wasZoomed = false;
			state.initialized = false;
			state.reachedFullZoom = false;
		}
		return clampedRegionFocus;
	}

	const projectPosition = (position: { cx: number; cy: number } | null) =>
		position ? projectCursorPositionToViewport(position, config.sourceCrop) : null;
	const sourceCursorPos = interpolateCursorPosition(cursorSamples, timeMs);
	// While a typing zoom is active the caret outranks the pointer, so the
	// camera keeps the text being edited in view even when the mouse is idle
	// somewhere else on screen.
	const typingFocus = config.followTyping ? resolveTypingFocus(cursorSamples, timeMs) : null;
	let cursorPos = projectPosition(typingFocus ?? sourceCursorPos);
	if (typingFocus && !cursorPos?.visible) {
		cursorPos = projectPosition(sourceCursorPos);
	}
	// Hidden cursor movement outside the crop must not steer the visible camera.
	if (!cursorPos?.visible) {
		if (state.initialized) {
			return { cx: state.focusX, cy: state.focusY };
		}

		return clampedRegionFocus;
	}

	// Track when zoom reaches full strength
	if (zoomStrength >= 0.99) {
		state.reachedFullZoom = true;
	}
	const timeWentBackwards = state.initialized && timeMs + 0.5 < state.lastTimeMs;

	// The envelope can turn around before reaching full zoom. Hold its framing
	// on that descent, while a backwards seek still initializes the new target.
	const zoomingOut = config.zoomingOut ?? (state.reachedFullZoom && zoomStrength < 0.99);
	if (zoomingOut && state.initialized && !timeWentBackwards) {
		return { cx: state.frozenFocusX, cy: state.frozenFocusY };
	}

	if (config.lockToCenter) {
		// Vertical framing: the pointer is the camera target every frame. The
		// spring smooths the motion and the bounds keep the view on the content.
		const focus = clampFocus({ cx: cursorPos.cx, cy: cursorPos.cy });
		state.lastTimeMs = timeMs;
		state.initialized = true;
		state.wasZoomed = true;
		state.focusX = focus.cx;
		state.focusY = focus.cy;
		state.frozenFocusX = focus.cx;
		state.frozenFocusY = focus.cy;
		return focus;
	}

	if (!state.initialized || !state.wasZoomed || timeWentBackwards) {
		state.reachedFullZoom = zoomStrength >= 0.99;
		// Apply the same safe-zone rule on the first frame: a saved click target
		// may be far from the cursor by the time the zoom animation starts.
		const initialFocus = recenterFocusWhenCursorLeavesSafeZone(
			clampedRegionFocus,
			{ cx: cursorPos.cx, cy: cursorPos.cy },
			zoomScale,
			config.snapToEdgesRatio,
			bounds,
		);
		state.lastTimeMs = timeMs;
		state.initialized = true;
		state.wasZoomed = true;
		state.focusX = initialFocus.cx;
		state.focusY = initialFocus.cy;
		state.frozenFocusX = initialFocus.cx;
		state.frozenFocusY = initialFocus.cy;
		return initialFocus;
	}

	state.lastTimeMs = timeMs;

	const targetFocus = recenterFocusWhenCursorLeavesSafeZone(
		{ cx: state.focusX, cy: state.focusY },
		{ cx: cursorPos.cx, cy: cursorPos.cy },
		zoomScale,
		config.snapToEdgesRatio,
		bounds,
	);

	state.focusX = targetFocus.cx;
	state.focusY = targetFocus.cy;
	state.frozenFocusX = targetFocus.cx;
	state.frozenFocusY = targetFocus.cy;

	return targetFocus;
}
