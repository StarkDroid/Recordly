import { getSquircleSvgPath } from "@/lib/geometry/squircle";
import {
	type CropRegion,
	DEFAULT_WEBCAM_SIZE,
	DEFAULT_WEBCAM_SPLIT_HEIGHT,
	type WebcamCorner,
	type WebcamLayout,
	type WebcamPositionPreset,
	type WebcamShape,
} from "./types";

// Strongly rounded shoulders, with enough flatness to remain a squircle.
export const WEBCAM_SQUIRCLE_EXPONENT = 2.4;

export const WEBCAM_REFERENCE_VIEWPORT_WIDTH = 1920;

function clamp(value: number, min: number, max: number) {
	return Math.min(max, Math.max(min, value));
}

export function scaleWebcamOverlayPixels(value: number, containerWidth: number): number {
	const safeValue = Number.isFinite(value) ? Math.max(0, value) : 0;
	const safeWidth = Number.isFinite(containerWidth) ? Math.max(0, containerWidth) : 0;
	return safeValue * (safeWidth / WEBCAM_REFERENCE_VIEWPORT_WIDTH);
}

export function getWebcamCornerRadiusPx(
	roundnessPercent: number,
	width: number,
	height: number,
	shape?: WebcamShape,
): number {
	if (shape === "circle") return Math.max(0, Math.min(width, height)) / 2;
	const safeRoundness = Number.isFinite(roundnessPercent) ? clamp(roundnessPercent, 0, 100) : 0;
	// 100% is half the short edge for every shape. Keep each slider step equal.
	return (Math.max(0, Math.min(width, height)) / 2) * (safeRoundness / 100);
}

export function getWebcamShapeExponent(shape?: WebcamShape): number {
	return shape === "circle" || shape === "rectangle" ? 2 : WEBCAM_SQUIRCLE_EXPONENT;
}

/** Split bands always use rectangular corners; the bubble mask would look wrong full-width. */
export function getWebcamEffectiveShape(
	shape: WebcamShape | undefined,
	layout?: WebcamLayout,
): WebcamShape {
	return layout === "split" ? "rectangle" : (shape ?? "squircle");
}

/** Frame-height fraction reserved for the split band, or undefined in overlay layout. */
export function getWebcamSplitBandFrac(
	webcam?: {
		layout?: WebcamLayout;
		splitHeight?: number;
		enabled?: boolean;
	} | null,
): number | undefined {
	if (webcam?.layout !== "split") return undefined;
	// A persisted split layout must not squeeze the screen into the top band
	// when there is no webcam to show in the reserved space.
	if (webcam.enabled === false) return undefined;
	const percent = clamp(
		Number.isFinite(webcam.splitHeight)
			? (webcam.splitHeight as number)
			: DEFAULT_WEBCAM_SPLIT_HEIGHT,
		10,
		60,
	);
	return percent / 100;
}

/**
 * Screen cover-fit (crop to fill, following the pointer) applies in split
 * layout, and in overlay layout once the user explicitly picks Overlay with
 * the webcam enabled. Untouched legacy projects keep the contain fit.
 */
export function getWebcamCoverFit(
	webcam?: {
		layout?: WebcamLayout;
		enabled?: boolean;
	} | null,
	frame?: { width: number; height: number } | null,
): boolean {
	// A vertical frame can never show a landscape screen legibly as a letterboxed
	// strip: cover it and let the pointer decide which part stays in view.
	if (frame && frame.width > 0 && frame.height > frame.width) return true;
	if (!webcam) return false;
	if (webcam.layout === "split") return true;
	return webcam.layout === "overlay" && webcam.enabled === true;
}

/** The cover crop pans with the recorded pointer unless the user turned follow off. */
export function isWebcamCursorFollowEnabled(
	webcam?: {
		layout?: WebcamLayout;
		enabled?: boolean;
		followCursor?: boolean;
	} | null,
	frame?: { width: number; height: number } | null,
): boolean {
	const portrait = Boolean(frame && frame.width > 0 && frame.height > frame.width);
	if (!portrait && !getWebcamCoverFit(webcam)) return false;
	return webcam?.followCursor !== false;
} /** Slider reads 100% for circles regardless of the stored roundness. */
export function getWebcamRoundnessValue(shape: WebcamShape | undefined, roundness: number): number {
	return shape === "circle" ? 100 : roundness;
}

/** Slider writes keep the shape in sync: 100% is a circle, everything else a squircle. */
export function getWebcamRoundnessPatch(
	roundness: number,
	shape?: WebcamShape,
): { roundness: number; shape?: WebcamShape } {
	const value = Math.max(0, Math.min(100, Math.round(roundness)));
	if (shape === "rectangle") return { roundness: value };
	return { roundness: value, shape: value >= 100 ? "circle" : "squircle" };
}

export function getWebcamClipPath(
	roundness: number,
	width: number,
	height: number,
	shape?: WebcamShape,
): string {
	if (shape === "circle") return "circle(50% at 50% 50%)";
	if (shape === "rectangle")
		return `inset(0 round ${getWebcamCornerRadiusPx(roundness, width, height, shape)}px)`;
	return `path('${getSquircleSvgPath({
		x: 0,
		y: 0,
		width,
		height,
		radius: getWebcamCornerRadiusPx(roundness, width, height),
		exponent: WEBCAM_SQUIRCLE_EXPONENT,
	})}')`;
}

export function getWebcamPositionForPreset(preset: WebcamPositionPreset): { x: number; y: number } {
	switch (preset) {
		case "top-left":
			return { x: 0, y: 0 };
		case "top-center":
			return { x: 0.5, y: 0 };
		case "top-right":
			return { x: 1, y: 0 };
		case "center-left":
			return { x: 0, y: 0.5 };
		case "center":
			return { x: 0.5, y: 0.5 };
		case "center-right":
			return { x: 1, y: 0.5 };
		case "bottom-left":
			return { x: 0, y: 1 };
		case "bottom-center":
			return { x: 0.5, y: 1 };
		case "custom":
			return { x: 1, y: 1 };
		case "bottom-right":
		default:
			return { x: 1, y: 1 };
	}
}

function isCornerPreset(preset: WebcamPositionPreset): preset is WebcamCorner {
	return (
		preset === "top-left" ||
		preset === "top-right" ||
		preset === "bottom-left" ||
		preset === "bottom-right"
	);
}

export function resolveWebcamCorner(
	preset: WebcamPositionPreset,
	legacyCorner: WebcamCorner,
): WebcamCorner {
	return isCornerPreset(preset) ? preset : legacyCorner;
}

export function getWebcamOverlayScale(zoomScale: number, reactToZoom: boolean): number {
	const safeZoomScale = Number.isFinite(zoomScale) && zoomScale > 0 ? zoomScale : 1;
	const shrink = 1 - 1 / safeZoomScale;
	return reactToZoom ? 1 - shrink * 0.7 : 1;
}

export function getWebcamOverlaySizePx({
	containerWidth,
	containerHeight,
	sizePercent,
	margin,
	zoomScale,
	reactToZoom,
}: {
	containerWidth: number;
	containerHeight: number;
	sizePercent: number;
	margin: number;
	zoomScale: number;
	reactToZoom: boolean;
}): number {
	const minDimension = Math.min(containerWidth, containerHeight);
	const clampedSizePercent = clamp(sizePercent, 10, 100);
	const safeMargin = Math.max(0, margin);
	const maxSize = Math.max(0, minDimension - safeMargin * 2);
	const scaledSize =
		minDimension * (clampedSizePercent / 100) * getWebcamOverlayScale(zoomScale, reactToZoom);

	// The percentage control sets the base size. A preview-pixel minimum here
	// stops portrait cameras mid-zoom and gives export a different final size.
	return Math.min(maxSize, Math.max(0, scaledSize));
}

export function getWebcamOverlayDimensionsPx({
	containerWidth,
	containerHeight,
	widthPercent,
	heightPercent,
	margin,
	zoomScale,
	reactToZoom,
	shape,
	layout,
	splitHeight,
}: {
	containerWidth: number;
	containerHeight: number;
	widthPercent: number;
	heightPercent: number;
	shape?: WebcamShape;
	margin: number;
	zoomScale: number;
	reactToZoom: boolean;
	layout?: WebcamLayout;
	splitHeight?: number;
}): { width: number; height: number } {
	if (layout === "split") {
		// Full-width bottom band; the screen keeps its own fit above it.
		const bandPercent = clamp(
			Number.isFinite(splitHeight) ? (splitHeight as number) : DEFAULT_WEBCAM_SPLIT_HEIGHT,
			10,
			60,
		);
		return {
			width: Math.max(0, containerWidth),
			height: Math.max(0, (containerHeight * bandPercent) / 100),
		};
	}
	return {
		width: getWebcamOverlaySizePx({
			containerWidth,
			containerHeight,
			sizePercent: widthPercent,
			margin,
			zoomScale,
			reactToZoom,
		}),
		height: getWebcamOverlaySizePx({
			containerWidth,
			containerHeight,
			sizePercent: shape === "circle" ? widthPercent : heightPercent,
			margin,
			zoomScale,
			reactToZoom,
		}),
	};
}

export function getWebcamOverlayPosition({
	containerWidth,
	containerHeight,
	size,
	width,
	height,
	margin,
	positionPreset,
	positionX,
	positionY,
	legacyCorner,
	layout,
}: {
	containerWidth: number;
	containerHeight: number;
	size?: number;
	width?: number;
	height?: number;
	margin: number;
	positionPreset: WebcamPositionPreset;
	positionX: number;
	positionY: number;
	legacyCorner: WebcamCorner;
	layout?: WebcamLayout;
}): { x: number; y: number } {
	const overlayHeight = Math.max(0, height ?? size ?? width ?? 0);
	if (layout === "split") {
		return { x: 0, y: Math.max(0, containerHeight - overlayHeight) };
	}
	const safeMargin = Math.max(0, margin);
	const overlayWidth = Math.max(0, width ?? size ?? 0);
	const availableWidth = Math.max(0, containerWidth - overlayWidth - safeMargin * 2);
	const availableHeight = Math.max(0, containerHeight - overlayHeight - safeMargin * 2);
	const presetPosition =
		positionPreset === "custom"
			? { x: clamp(positionX, 0, 1), y: clamp(positionY, 0, 1) }
			: getWebcamPositionForPreset(positionPreset || legacyCorner);

	return {
		x: safeMargin + availableWidth * presetPosition.x,
		y: safeMargin + availableHeight * presetPosition.y,
	};
}

export function normalizeWebcamCropRegion(cropRegion?: Partial<CropRegion> | null): CropRegion {
	const candidate = cropRegion ?? {};
	const rawX = Number.isFinite(candidate.x) ? (candidate.x as number) : 0;
	const rawY = Number.isFinite(candidate.y) ? (candidate.y as number) : 0;
	const x = clamp(rawX, 0, 0.99);
	const y = clamp(rawY, 0, 0.99);
	const width = clamp(
		Number.isFinite(candidate.width) ? (candidate.width as number) : 1,
		0.01,
		1 - x,
	);
	const height = clamp(
		Number.isFinite(candidate.height) ? (candidate.height as number) : 1,
		0.01,
		1 - y,
	);

	return { x, y, width, height };
}

export function isWebcamCropRegionDefault(cropRegion?: Partial<CropRegion> | null): boolean {
	const crop = normalizeWebcamCropRegion(cropRegion);
	return crop.x <= 0 && crop.y <= 0 && crop.width >= 1 && crop.height >= 1;
}

export function getWebcamCropSourceRect(
	cropRegion: Partial<CropRegion> | null | undefined,
	sourceWidth: number,
	sourceHeight: number,
): { sx: number; sy: number; sw: number; sh: number } {
	const crop = normalizeWebcamCropRegion(cropRegion);
	const safeWidth = Math.max(1, sourceWidth);
	const safeHeight = Math.max(1, sourceHeight);
	const sx = clamp(crop.x * safeWidth, 0, safeWidth - 1);
	const sy = clamp(crop.y * safeHeight, 0, safeHeight - 1);
	const sw = clamp(crop.width * safeWidth, 1, safeWidth - sx);
	const sh = clamp(crop.height * safeHeight, 1, safeHeight - sy);

	return { sx, sy, sw, sh };
}

export function getCropMatchedWebcamHeightPercent(
	widthPercent: number,
	heightPercent: number,
	sourceWidth: number | null | undefined,
	sourceHeight: number | null | undefined,
	cropRegion: Partial<CropRegion> | null | undefined,
	shape?: WebcamShape,
): number {
	const safeWidthPercent = Number.isFinite(widthPercent) ? widthPercent : DEFAULT_WEBCAM_SIZE;
	const safeHeightPercent = Number.isFinite(heightPercent) ? heightPercent : safeWidthPercent;
	if (
		shape === "squircle" ||
		shape === "circle" ||
		Math.abs(safeWidthPercent - safeHeightPercent) > 0.001
	) {
		return clamp(safeHeightPercent, 10, 100);
	}

	const crop = normalizeWebcamCropRegion(cropRegion);
	if (crop.x <= 0 && crop.y <= 0 && crop.width >= 1 && crop.height >= 1) {
		return clamp(safeHeightPercent, 10, 100);
	}

	const sourceAspect =
		Number.isFinite(sourceWidth) &&
		Number.isFinite(sourceHeight) &&
		sourceWidth != null &&
		sourceHeight != null &&
		sourceWidth > 0 &&
		sourceHeight > 0
			? sourceWidth / sourceHeight
			: 1;
	const cropAspect = (crop.width * sourceAspect) / Math.max(0.001, crop.height);
	if (!Number.isFinite(cropAspect) || cropAspect <= 0) {
		return clamp(safeHeightPercent, 10, 100);
	}

	return clamp(safeWidthPercent / cropAspect, 10, 100);
}
