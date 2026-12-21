import { isCinematicZoomMotion } from "../cursorMotionPresets";
import type { CropRegion, CursorTelemetryPoint, ZoomFocus, ZoomRegion } from "../types";
import { ZOOM_DEPTH_SCALES } from "../types";
import { DEFAULT_FOCUS } from "./constants";
import {
	type CursorFollowCameraState,
	computeCursorFollowFocus,
	createCursorFollowCameraState,
	resetCursorFollowCamera,
	resolveTypingFocus,
	SNAP_TO_EDGES_RATIO_AUTO,
} from "./cursorFollowCamera";
import { interpolateCursorPosition } from "./cursorPosition";
import { projectCursorPositionToViewport } from "./cursorViewport";
import { clampFocusToBounds, type FocusBounds, getVisibleContentFocusBounds } from "./focusUtils";
import { findDominantRegion } from "./zoomRegionUtils";

export type SceneZoomTarget = {
	scale: number;
	focus: ZoomFocus;
	progress: number;
	connected?: boolean;
	cinematic?: boolean;
	automatic?: boolean;
	/** Keep the focus centered through the zoom envelope (locked vertical framing). */
	lockFocusToCenter?: boolean;
	/** Minimum scale needed to keep the tracked pointer inside the frame. */
	trackingScaleFloor?: number;
	/** Magnification the focus must respect when `scale` itself stays at 1 (cover fit). */
	focusScale?: number;
	/** The caret, not the pointer, owns the framing of this target. */
	followTyping?: boolean;
};

export type PreviewMotionMode = "spring" | "snap" | "preserve";

/** Deepest automatic push-in while tracking a pointer near the content edge. */
export const MAX_TRACKING_SCALE = 2.2;

const connectedCameras = new WeakMap<
	CursorFollowCameraState,
	{
		key: string;
		startFocus: ZoomFocus;
		endCamera: CursorFollowCameraState;
	}
>();

/**
 * Decide how the preview camera should react to the current transport state.
 * A plain pause must preserve the last composed frame; recomputing the projected
 * target there causes the image to jump as soon as the user presses Space.
 */
export function resolvePreviewMotionMode({
	isPlaying,
	isSeeking,
	shouldSnapPausedFrame,
	zoomClassicMode,
}: {
	isPlaying: boolean;
	isSeeking: boolean;
	shouldSnapPausedFrame: boolean;
	zoomClassicMode: boolean;
}): PreviewMotionMode {
	if (isSeeking || shouldSnapPausedFrame || (isPlaying && zoomClassicMode)) {
		return "snap";
	}

	return isPlaying ? "spring" : "preserve";
}

/** Match export's one-composition-per-media-frame behavior. */
export function shouldComposePreviewFrame({
	motionMode,
	isSeeking = false,
	contentTimeChanged,
	shouldSnapPausedFrame,
	hasPendingNeutralFrame = false,
}: {
	motionMode: PreviewMotionMode;
	isSeeking?: boolean;
	contentTimeChanged: boolean;
	shouldSnapPausedFrame: boolean;
	hasPendingNeutralFrame?: boolean;
}): boolean {
	// Do not consume the pending composition against the old decoded image.
	if (isSeeking || (motionMode === "preserve" && !hasPendingNeutralFrame)) {
		return false;
	}

	return contentTimeChanged || shouldSnapPausedFrame;
}

/** Resolve the camera target for a media timestamp, independent of renderer. */
export function resolveSceneZoomTarget({
	zoomRegions,
	timeMs,
	cursorTimeMs = timeMs,
	connectZooms,
	zoomInDurationMs,
	zoomOutDurationMs,
	connectedZoomGapMs,
	connectedZoomDurationMs,
	zoomClassicMode,
	cursorTelemetry,
	cursorFollowCamera,
	sourceCrop,
	coverFollowScale,
	stageSize,
	baseMask,
	lockCursorToCenter,
}: {
	zoomRegions: ZoomRegion[];
	timeMs: number;
	cursorTimeMs?: number;
	connectZooms?: boolean;
	zoomInDurationMs?: number;
	zoomOutDurationMs?: number;
	connectedZoomGapMs?: number;
	connectedZoomDurationMs?: number;
	zoomClassicMode?: boolean;
	cursorTelemetry?: CursorTelemetryPoint[];
	cursorFollowCamera: CursorFollowCameraState;
	sourceCrop?: CropRegion;
	/** Split layout: follow the pointer at this effective magnification even without a zoom region. */
	coverFollowScale?: number;
	/** Frame the camera is rendered into, used to keep the view on the video content. */
	stageSize?: { width: number; height: number };
	/** Displayed video content rect on the stage. */
	baseMask?: { width: number; height: number };
	/** Vertical framing: keep the pointer centered instead of using a safe zone. */
	lockCursorToCenter?: boolean;
}): SceneZoomTarget {
	const focusBounds = (scale: number): FocusBounds | undefined =>
		stageSize && baseMask
			? getVisibleContentFocusBounds({ stageSize, mask: baseMask, scale })
			: undefined;
	const followConfig = (scale: number, zoomingOut: boolean, followTyping = false) => ({
		snapToEdgesRatio: SNAP_TO_EDGES_RATIO_AUTO,
		sourceCrop,
		zoomingOut,
		followTyping,
		lockToCenter: lockCursorToCenter === true && !zoomClassicMode,
		focusBounds: focusBounds(scale),
	});
	// A typing zoom tracks the caret recorded with the keystrokes instead of
	// the pointer, so text that grows or wraps stays framed.
	let typingFollow = false;
	// Vertical framing: the pointer is the camera target in every phase. A zoom
	// region then changes only the scale around where the pointer already is,
	// instead of pulling the camera to the region's stored focus (which makes
	// the screen travel, smears, and can uncover the background).
	const lockedCursorFocus = (
		scaleAtFocus: number,
	): { focus: ZoomFocus; scaleFloor: number } | null => {
		if (!lockCursorToCenter || zoomClassicMode || !cursorTelemetry?.length) return null;
		// A manual region is an explicit framing choice; keep it.
		if (region?.mode === "manual") return null;
		const sourcePosition =
			(typingFollow ? resolveTypingFocus(cursorTelemetry, cursorTimeMs) : null) ??
			interpolateCursorPosition(cursorTelemetry, cursorTimeMs);
		const position = sourcePosition
			? projectCursorPositionToViewport(sourcePosition, sourceCrop)
			: null;
		if (!position?.visible) return null;
		// Near a content edge the pointer cannot be centered at the region
		// scale, so push in just enough to center it (capped) - the same
		// magnification limit the zoom depths already use.
		let scaleFloor = 1;
		if (stageSize && baseMask) {
			const edgeX = Math.min(position.cx, 1 - position.cx) * baseMask.width;
			const edgeY = Math.min(position.cy, 1 - position.cy) * baseMask.height;
			scaleFloor = Math.min(
				MAX_TRACKING_SCALE,
				Math.max(
					1,
					edgeX > 0 ? stageSize.width / 2 / edgeX : MAX_TRACKING_SCALE,
					edgeY > 0 ? stageSize.height / 2 / edgeY : MAX_TRACKING_SCALE,
				),
			);
		}
		const bounds = focusBounds(Math.max(scaleAtFocus, scaleFloor));
		const focus = { cx: position.cx, cy: position.cy };
		return {
			focus: bounds ? clampFocusToBounds(focus, bounds) : focus,
			scaleFloor,
		};
	};
	const { region, strength, zoomingOut, blendedScale, transition, completedTransition } =
		findDominantRegion(zoomRegions, timeMs, {
			connectZooms,
			zoomInDurationMs,
			zoomOutDurationMs,
			connectedZoomGapMs,
			connectedZoomDurationMs,
			sourceCrop,
		});
	typingFollow = region?.follow === "typing";

	if (!region || strength <= 0) {
		connectedCameras.delete(cursorFollowCamera);
		// Split layout crops the screen to its half; without a zoom region the
		// crop still tracks the pointer so the point of interest stays framed.
		// An explicit zoom region (any depth) overrides this follow behavior.
		if (
			coverFollowScale !== undefined &&
			coverFollowScale > 1 &&
			!zoomClassicMode &&
			cursorTelemetry?.length
		) {
			const focus = computeCursorFollowFocus(
				cursorFollowCamera,
				cursorTelemetry,
				cursorTimeMs,
				coverFollowScale,
				1,
				DEFAULT_FOCUS,
				// A vertical frame locks the pointer to the center; a landscape
				// split layout keeps the upstream safe zone.
				followConfig(coverFollowScale, false),
			);
			const locked = lockedCursorFocus(1);
			return {
				scale: 1,
				focus,
				progress: 1,
				automatic: true,
				connected: true,
				focusScale: coverFollowScale,
				...(locked
					? { lockFocusToCenter: true, trackingScaleFloor: locked.scaleFloor }
					: {}),
			};
		}
		// A later zoom-in must not inherit the previous zoom-out's frozen focus.
		resetCursorFollowCamera(cursorFollowCamera);
		return { scale: 1, focus: DEFAULT_FOCUS, progress: 0 };
	}

	const weight = {
		...(isCinematicZoomMotion({ zoomInDurationMs, zoomOutDurationMs })
			? { cinematic: true }
			: {}),
		...(region.mode === "manual" ? {} : { automatic: true }),
	};
	const scale = blendedScale ?? ZOOM_DEPTH_SCALES[region.depth];
	if (transition) {
		let camera = connectedCameras.get(cursorFollowCamera);
		if (camera?.key !== transition.key) {
			if (camera) Object.assign(cursorFollowCamera, camera.endCamera);
			camera = {
				key: transition.key,
				startFocus: cursorFollowCamera.initialized
					? { cx: cursorFollowCamera.focusX, cy: cursorFollowCamera.focusY }
					: transition.startFocus,
				endCamera: createCursorFollowCameraState(),
			};
			connectedCameras.set(cursorFollowCamera, camera);
		}
		const endFocus =
			!zoomClassicMode && region.mode !== "manual" && cursorTelemetry?.length
				? computeCursorFollowFocus(
						camera.endCamera,
						cursorTelemetry,
						cursorTimeMs,
						transition.endScale,
						strength,
						transition.endFocus,
						followConfig(transition.endScale, zoomingOut, typingFollow),
					)
				: transition.endFocus;
		const lockedTransitionFocus = lockedCursorFocus(scale);
		return {
			...weight,
			scale,
			focus: lockedTransitionFocus?.focus ?? {
				cx:
					camera.startFocus.cx +
					(endFocus.cx - camera.startFocus.cx) * transition.progress,
				cy:
					camera.startFocus.cy +
					(endFocus.cy - camera.startFocus.cy) * transition.progress,
			},
			progress: strength,
			connected: true,
			...(typingFollow ? { followTyping: true } : {}),
			...(lockedTransitionFocus
				? {
						lockFocusToCenter: true,
						trackingScaleFloor: lockedTransitionFocus.scaleFloor,
					}
				: {}),
		};
	}
	const pendingCamera = connectedCameras.get(cursorFollowCamera);
	const connectedCamera =
		pendingCamera?.key === completedTransition?.key ? pendingCamera : undefined;
	if (pendingCamera && !connectedCamera) {
		connectedCameras.delete(cursorFollowCamera);
		resetCursorFollowCamera(cursorFollowCamera);
	}
	if (completedTransition && timeMs < region.startMs) {
		// Hold the spring goal until the incoming block starts; physical settling continues.
		const focus = connectedCamera?.endCamera.initialized
			? { cx: connectedCamera.endCamera.focusX, cy: connectedCamera.endCamera.focusY }
			: region.focus;
		const heldFocus = lockedCursorFocus(scale);
		return {
			...weight,
			scale,
			focus: heldFocus?.focus ?? focus,
			progress: strength,
			connected: true,
			...(typingFollow ? { followTyping: true } : {}),
			...(heldFocus
				? { lockFocusToCenter: true, trackingScaleFloor: heldFocus.scaleFloor }
				: {}),
		};
	}
	if (connectedCamera) {
		Object.assign(cursorFollowCamera, connectedCamera.endCamera);
		connectedCameras.delete(cursorFollowCamera);
	}
	let focus = region.focus;
	if (
		!zoomClassicMode &&
		region.mode !== "manual" &&
		cursorTelemetry &&
		cursorTelemetry.length > 0
	) {
		focus = computeCursorFollowFocus(
			cursorFollowCamera,
			cursorTelemetry,
			cursorTimeMs,
			scale,
			strength,
			region.focus,
			followConfig(scale, zoomingOut, typingFollow),
		);
	} else {
		// Manual/classic framing owns the camera until automatic follow resumes.
		resetCursorFollowCamera(cursorFollowCamera);
	}

	const finalFocus = lockedCursorFocus(scale);
	return {
		...weight,
		scale,
		focus: finalFocus?.focus ?? focus,
		progress: strength,
		connected: Boolean(completedTransition),
		...(typingFollow ? { followTyping: true } : {}),
		...(finalFocus
			? { lockFocusToCenter: true, trackingScaleFloor: finalFocus.scaleFloor }
			: {}),
	};
}
