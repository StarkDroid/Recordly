import {
	type CropRegion,
	clampFocusToDepth,
	ZOOM_DEPTH_SCALES,
	type ZoomDepth,
	type ZoomFocus,
	type ZoomRegion,
} from "../types";
import { projectCursorPositionToViewport } from "./cursorViewport";

export function getZoomFocusSpace(region: ZoomRegion): "source" | "viewport" {
	// Older projects have no coordinate-space marker. Manual targets were picked
	// in the viewport; automatic targets were recorded in source coordinates.
	return region.focusSpace ?? (region.mode === "manual" ? "viewport" : "source");
}

export function projectZoomFocusToViewport(region: ZoomRegion, sourceCrop?: CropRegion): ZoomFocus {
	if (getZoomFocusSpace(region) === "viewport") return region.focus;
	const projected = projectCursorPositionToViewport(region.focus, sourceCrop);
	return { cx: projected.cx, cy: projected.cy };
}

interface StageSize {
	width: number;
	height: number;
}

function clamp(value: number, min: number, max: number) {
	return Math.max(min, Math.min(max, value));
}

function easeIntoBoundary(normalized: number) {
	const t = clamp(normalized, 0, 1);
	return -t * t * t + 2 * t * t;
}

function softClampToRange(value: number, min: number, max: number, softness: number) {
	const clamped = clamp(value, min, max);

	if (softness <= 0 || max <= min) {
		return clamped;
	}

	if (clamped < min + softness) {
		const normalized = (clamped - min) / softness;
		return min + softness * easeIntoBoundary(normalized);
	}

	if (clamped > max - softness) {
		const normalized = (max - clamped) / softness;
		return max - softness * easeIntoBoundary(normalized);
	}

	return clamped;
}

export interface FocusBounds {
	minX: number;
	maxX: number;
	minY: number;
	maxY: number;
}

/**
 * Focus bounds that keep the visible camera window inside the displayed video
 * content. `mask` is the video content rect on the stage (it can overflow the
 * stage on one axis and be shorter on another). An axis whose content cannot
 * cover the stage has a single stable position: centered.
 */
export function getVisibleContentFocusBounds(params: {
	stageSize: StageSize;
	mask: { width: number; height: number };
	scale: number;
}): FocusBounds {
	const { stageSize, mask, scale } = params;
	const safeScale = Math.max(1e-3, scale);
	const axis = (stage: number, size: number) => {
		if (stage <= 0 || size <= 0) return { min: 0.5, max: 0.5 };
		const halfSpan = stage / (2 * safeScale * size);
		if (!Number.isFinite(halfSpan) || halfSpan >= 0.5) return { min: 0.5, max: 0.5 };
		return { min: halfSpan, max: 1 - halfSpan };
	};
	const x = axis(stageSize.width, mask.width);
	const y = axis(stageSize.height, mask.height);
	return { minX: x.min, maxX: x.max, minY: y.min, maxY: y.max };
}

export function clampFocusToBounds(focus: ZoomFocus, bounds: FocusBounds): ZoomFocus {
	return {
		cx: clamp(focus.cx, bounds.minX, bounds.maxX),
		cy: clamp(focus.cy, bounds.minY, bounds.maxY),
	};
}

/** Half of the visible source span per axis, derived from the focus bounds. */
export function getBoundsHalfSpan(bounds: FocusBounds): { x: number; y: number } {
	const axis = (min: number, max: number) => {
		if (max <= min) return 0;
		return Math.max(0, (1 - (max - min)) / 2);
	};
	return { x: axis(bounds.minX, bounds.maxX), y: axis(bounds.minY, bounds.maxY) };
}

function getFocusBounds(depth: ZoomDepth) {
	const zoomScale = ZOOM_DEPTH_SCALES[depth];
	return getFocusBoundsForScale(zoomScale);
}

function getFocusBoundsForScale(zoomScale: number) {
	const marginX = 1 / (2 * zoomScale);
	const marginY = 1 / (2 * zoomScale);

	return {
		minX: marginX,
		maxX: 1 - marginX,
		minY: marginY,
		maxY: 1 - marginY,
	};
}

export function clampFocusToStage(
	focus: ZoomFocus,
	depth: ZoomDepth,
	_stageSize: StageSize,
): ZoomFocus {
	const baseFocus = clampFocusToDepth(focus, depth);
	const bounds = getFocusBounds(depth);

	return {
		cx: clamp(baseFocus.cx, bounds.minX, bounds.maxX),
		cy: clamp(baseFocus.cy, bounds.minY, bounds.maxY),
	};
}

export function clampFocusToScale(focus: ZoomFocus, zoomScale: number): ZoomFocus {
	const baseFocus = {
		cx: clamp(focus.cx, 0, 1),
		cy: clamp(focus.cy, 0, 1),
	};
	const bounds = getFocusBoundsForScale(zoomScale);

	return {
		cx: clamp(baseFocus.cx, bounds.minX, bounds.maxX),
		cy: clamp(baseFocus.cy, bounds.minY, bounds.maxY),
	};
}

export function softenFocusToScale(focus: ZoomFocus, zoomScale: number): ZoomFocus {
	const baseFocus = {
		cx: clamp(focus.cx, 0, 1),
		cy: clamp(focus.cy, 0, 1),
	};
	const bounds = getFocusBoundsForScale(zoomScale);
	const horizontalRange = bounds.maxX - bounds.minX;
	const verticalRange = bounds.maxY - bounds.minY;
	const horizontalSoftness = Math.min(0.12, horizontalRange * 0.35);
	const verticalSoftness = Math.min(0.12, verticalRange * 0.35);

	return {
		cx: softClampToRange(baseFocus.cx, bounds.minX, bounds.maxX, horizontalSoftness),
		cy: softClampToRange(baseFocus.cy, bounds.minY, bounds.maxY, verticalSoftness),
	};
}

/**
 * Edge snap algorithm for cursor-follow camera.
 *
 * Maps cursor position through a clamped linear remap so the camera
 * pins to the edge when the cursor is within `snapToEdgesRatio` of
 * the viewport boundary.
 *
 * With snapToEdgesRatio = 0.25 (default for manual zooms):
 *   cursor ∈ [0, 0.25]   → output 0   (camera pinned to left/top)
 *   cursor ∈ [0.25, 0.75] → linearly maps 0→1 (camera follows)
 *   cursor ∈ [0.75, 1.0]  → output 1   (camera pinned to right/bottom)
 *
 * The result is then mapped back to focus-space bounds for the given
 * zoom scale, so the camera stays within the valid viewport.
 *
 * @param snapToEdgesRatio 0.25 for manual zooms, 0.5 for system/auto zooms
 */
export function edgeSnapFocus(
	cursorFocus: ZoomFocus,
	zoomScale: number,
	snapToEdgesRatio: number,
): ZoomFocus {
	const bounds = getFocusBoundsForScale(zoomScale);

	const snappedX = clampedInterpolate(
		cursorFocus.cx,
		snapToEdgesRatio,
		1 - snapToEdgesRatio + 0.0001,
	);
	const snappedY = clampedInterpolate(
		cursorFocus.cy,
		snapToEdgesRatio,
		1 - snapToEdgesRatio + 0.0001,
	);

	return {
		cx: bounds.minX + snappedX * (bounds.maxX - bounds.minX),
		cy: bounds.minY + snappedY * (bounds.maxY - bounds.minY),
	};
}

/**
 * Clamped linear interpolation: maps `value` from [inMin, inMax] → [0, 1].
 */
function clampedInterpolate(value: number, inMin: number, inMax: number): number {
	if (inMax <= inMin) return 0;
	const t = (value - inMin) / (inMax - inMin);
	return clamp(t, 0, 1);
}

export function stageFocusToVideoSpace(
	focus: ZoomFocus,
	stageSize: StageSize,
	videoSize: { width: number; height: number },
	baseScale: number,
	baseOffset: { x: number; y: number },
): ZoomFocus {
	if (
		!stageSize.width ||
		!stageSize.height ||
		!videoSize.width ||
		!videoSize.height ||
		baseScale <= 0
	) {
		return focus;
	}

	const stageX = focus.cx * stageSize.width;
	const stageY = focus.cy * stageSize.height;

	const videoNormX = (stageX - baseOffset.x) / (videoSize.width * baseScale);
	const videoNormY = (stageY - baseOffset.y) / (videoSize.height * baseScale);

	return {
		cx: videoNormX,
		cy: videoNormY,
	};
}
