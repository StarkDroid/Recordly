import { clampFocusToScale } from "./focusUtils";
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

	if (target.focusScale) {
		// Cover fit keeps `scale` at 1; the crop comes from the mask overflowing the
		// stage. Clamp each overflowing axis so the visible crop stays in the source.
		const clampAxis = (value: number, stage: number, mask: number) => {
			if (mask <= stage) return value;
			// The zoom scale is 1 under cover fit, so the visible half-span comes
			// straight from the cover magnification.
			const margin = Math.min(0.5, 1 / (2 * target.focusScale!));
			return Math.max(margin, Math.min(value, 1 - margin));
		};
		return {
			cx: clampAxis(focus.cx, stageSize.width, baseMask.width),
			cy: clampAxis(focus.cy, stageSize.height, baseMask.height),
		};
	}

	const widthFraction = baseMask.width / stageSize.width;
	const heightFraction = baseMask.height / stageSize.height;
	if (Math.abs(widthFraction - heightFraction) < 0.001) return focus;

	// Correct the destination on the letterboxed axis before the camera eases toward it.
	const axis = widthFraction < heightFraction ? "cx" : "cy";
	const fraction = Math.min(widthFraction, heightFraction);
	const margin = Math.min(0.5, 1 / (2 * fraction * target.scale));
	return { ...focus, [axis]: Math.max(margin, Math.min(focus[axis], 1 - margin)) };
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
	const goal = resolveCameraTargetFocus(target, stageSize, baseMask);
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
		if (target.connected) scale = advanceCameraSpring(springScale, scale, deltaMs, config);
		focusX = advanceCameraSpring(springX, focusX, deltaMs, config);
		focusY = advanceCameraSpring(springY, focusY, deltaMs, config);
	}
	if (target.progress <= 0) return { scale: 1, x: 0, y: 0 };
	if (!target.connected || snap || deltaMs <= 0) {
		// Isolated zoom envelopes already include their spring response. Sync the
		// depth state here so a later connected move begins at the displayed depth.
		Object.assign(springScale, { value: scale, velocity: 0, initialized: true });
	}

	// A shrinking zoom has tighter focus bounds; a trailing pan must stay inside them.
	let focus = clampFocusToScale(
		{ cx: focusX, cy: focusY },
		target.focusScale ?? scale,
	);
	if (cursor && target.focusScale) {
		// The spring can lag a fast pointer. Pull the composed camera back so the
		// pointer never leaves the visible frame, and adopt the correction so the
		// spring does not immediately pull it out again.
		const followScale = target.focusScale;
		const halfSpan = 1 / (2 * followScale);
		const inset = halfSpan * 0.15;
		const keepInside = (value: number, pointer: number) => {
			if (pointer < value - halfSpan + inset) return pointer + halfSpan - inset;
			if (pointer > value + halfSpan - inset) return pointer - halfSpan + inset;
			return value;
		};
		const guarded = clampFocusToScale(
			{ cx: keepInside(focus.cx, cursor.cx), cy: keepInside(focus.cy, cursor.cy) },
			followScale,
		);
		if (guarded.cx !== focus.cx || guarded.cy !== focus.cy) {
			Object.assign(springX, { value: guarded.cx, velocity: 0, initialized: true });
			Object.assign(springY, { value: guarded.cy, velocity: 0, initialized: true });
			focus = guarded;
		}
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
	});
}
