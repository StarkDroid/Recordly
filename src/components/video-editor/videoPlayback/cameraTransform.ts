import { clampFocusToBounds, getBoundsHalfSpan, getVisibleContentFocusBounds } from "./focusUtils";
import {
	type CursorSpringTuning,
	clampDeltaMs,
	getZoomSpringConfig,
	resetSpringState,
	type SpringConfig,
	type SpringState,
	stepSpringValue,
} from "./motionSmoothing";
import type { SceneZoomTarget } from "./sceneMotion";
import { computeZoomTransform } from "./zoomTransform";

function advanceCameraSpring(
	state: SpringState,
	target: number,
	deltaMs: number,
	config: SpringConfig,
) {
	const elapsedMs = Number.isFinite(deltaMs) && deltaMs > 0 ? deltaMs : 1000 / 60;
	// The shared solver limits each step. Subdivide the whole media
	// interval so a delayed preview frame doesn't leave the camera behind it.
	const steps = Math.ceil(elapsedMs / clampDeltaMs(elapsedMs));
	for (let step = 0; step < steps; step += 1) {
		stepSpringValue(state, target, elapsedMs / steps, config);
		if (state.value === target && state.velocity === 0) break;
	}
	return state.value;
}

export function resolveCameraTargetFocus(
	target: SceneZoomTarget,
	stageSize: { width: number; height: number },
	baseMask: { width: number; height: number },
) {
	const { focus } = target;
	if (!target.automatic || stageSize.width <= 0 || stageSize.height <= 0) return focus;
	if (baseMask.width <= 0 || baseMask.height <= 0) return focus;

	// Keep the visible camera window inside the video content. This covers both
	// automatic kinds: an explicit zoom region following the pointer, and the
	// cover-fit pointer follow. The mask already carries any cover-fit
	// magnification, so the applied camera scale is all that is left.
	const bounds = getVisibleContentFocusBounds({
		stageSize,
		mask: baseMask,
		scale: target.scale,
	});
	return clampFocusToBounds(focus, bounds);
}

/** Smooth camera panning without extending the timeline's zoom envelope. */
export function computeCameraTransform({
	target,
	stageSize,
	baseMask,
	springScale,
	springX,
	springY,
	deltaMs,
	snap = false,
	zoomSmoothness,
	tuning,
	center,
	cursor,
}: {
	target: SceneZoomTarget;
	stageSize: { width: number; height: number };
	baseMask: { x: number; y: number; width: number; height: number };
	springScale: SpringState;
	springX: SpringState;
	springY: SpringState;
	deltaMs: number;
	snap?: boolean;
	zoomSmoothness?: number;
	tuning?: CursorSpringTuning;
	center?: { x: number; y: number };
	/** Pointer position in viewport coordinates, used to keep it inside the frame. */
	cursor?: { cx: number; cy: number } | null;
}) {
	let scale = target.scale;
	if (target.lockFocusToCenter && target.trackingScaleFloor) {
		// Push in just enough that a pointer near the content edge can stay
		// inside the frame; the scale spring smooths the change.
		scale = Math.max(scale, target.trackingScaleFloor);
	}
	const goal = resolveCameraTargetFocus({ ...target, scale }, stageSize, baseMask);
	let focusX = goal.cx;
	let focusY = goal.cy;
	if (snap || deltaMs <= 0 || target.progress <= 0) {
		resetSpringState(springScale, scale);
		resetSpringState(springX, focusX);
		resetSpringState(springY, focusY);
	} else {
		// Blocks change the spring's goal, not its position or momentum. Keep
		// integrating through the incoming block so a pan can settle naturally.
		const config = getZoomSpringConfig(zoomSmoothness, tuning, target.cinematic);
		const focusConfig = target.lockFocusToCenter
			? getZoomSpringConfig(zoomSmoothness, tuning, target.cinematic, true)
			: config;
		if (target.connected) scale = advanceCameraSpring(springScale, scale, deltaMs, config);
		focusX = advanceCameraSpring(springX, focusX, deltaMs, focusConfig);
		focusY = advanceCameraSpring(springY, focusY, deltaMs, focusConfig);
	}
	if (target.progress <= 0) return { scale: 1, x: 0, y: 0 };
	if (!target.connected || snap || deltaMs <= 0) {
		// Isolated zoom envelopes already include their spring response. Sync the
		// depth state here so a later connected move begins at the displayed depth,
		// not the envelope's full depth. Otherwise pointer-follow after a zoom
		// would spring from the old zoom scale and zoom out a second time.
		const displayedScale = 1 + (scale - 1) * target.progress;
		Object.assign(springScale, { value: displayedScale, velocity: 0, initialized: true });
	}

	// A shrinking zoom has tighter focus bounds; a trailing pan must stay inside them.
	// The bounds must match the scale actually used to place the content: a
	// cursor-locked frame translates with the interpolated envelope scale, not
	// the target scale.
	const translationScale = target.lockFocusToCenter
		? 1 + (scale - 1) * Math.min(1, Math.max(0, target.progress))
		: scale;
	const bounds = getVisibleContentFocusBounds({
		stageSize,
		mask: baseMask,
		scale: translationScale,
	});
	let focus = clampFocusToBounds({ cx: focusX, cy: focusY }, bounds);
	if (
		cursor &&
		(target.automatic || target.focusScale) &&
		(target.progress >= 0.99 || target.lockFocusToCenter)
	) {
		// The spring can lag a fast pointer. Pull the composed view back so the
		// pointer never leaves the visible frame. The correction is applied to the
		// composed pose only; the spring keeps its own trajectory so the motion
		// stays continuous frame to frame.
		const halfSpan = getBoundsHalfSpan(bounds);
		const keepInside = (value: number, pointer: number, span: number) => {
			if (span <= 0) return value;
			const inset = span * 0.1;
			if (pointer < value - span + inset) return pointer + span - inset;
			if (pointer > value + span - inset) return pointer - span + inset;
			return value;
		};
		focus = clampFocusToBounds(
			{
				cx: keepInside(focus.cx, cursor.cx, halfSpan.x),
				cy: keepInside(focus.cy, cursor.cy, halfSpan.y),
			},
			bounds,
		);
	}
	if (snap || deltaMs <= 0) {
		// A composed seek is the next spring's starting position. Leaving it
		// uninitialized would snap again to a moving goal on the first resumed frame.
		Object.assign(springX, { value: focus.cx, velocity: 0, initialized: true });
		Object.assign(springY, { value: focus.cy, velocity: 0, initialized: true });
	}

	return computeZoomTransform({
		stageSize,
		baseMask,
		zoomScale: scale,
		zoomProgress: target.progress,
		focusX: focus.cx,
		focusY: focus.cy,
		center,
		lockFocusToCenter: target.lockFocusToCenter,
	});
}
