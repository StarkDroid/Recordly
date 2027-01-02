import { Application, Graphics, Rectangle, Sprite } from "pixi.js";
import { getClampedCornerRadius } from "@/lib/geometry/squircle";
import { PADDING_SCALE_FACTOR } from "@/lib/paddingScale";
import {
	type DeviceFrame,
	type DeviceFrameOrientation,
	type DeviceFrameOrientationSetting,
	drawVideoScreenMask,
	getDeviceFrameInsets,
	hasDeviceFrame,
	resolveDeviceFrameOrientation,
} from "../deviceFrame";
import { ADVANCED_VERTICAL_PADDING_MAX, type CropRegion, type Padding } from "../types";

export { PADDING_SCALE_FACTOR } from "@/lib/paddingScale";
export const BASE_PREVIEW_WIDTH = 1920;
export const BASE_PREVIEW_HEIGHT = 1080;

export function scalePreviewBorderRadius(
	width: number,
	height: number,
	borderRadiusPercent = 0,
	frameSize?: { width: number; height: number },
): number {
	if (width <= 0 || height <= 0) {
		return 0;
	}

	// A video filling the output is the frame itself. Rounding its mask exposes
	// wallpaper in the output corners, so only inset/letterboxed video is rounded.
	// One rounded pixel on the shorter viewport side can shift the longer side
	// by its aspect ratio. Treat that fitting error as full bleed too.
	if (frameSize) {
		const tolerance = Math.max(
			1,
			frameSize.width / frameSize.height,
			frameSize.height / frameSize.width,
		);
		if (width >= frameSize.width - tolerance && height >= frameSize.height - tolerance)
			return 0;
	}
	return getClampedCornerRadius(
		width,
		height,
		(Math.min(width, height) * borderRadiusPercent) / 100,
	);
}

export function isZeroPadding(padding: Padding | number): boolean {
	if (typeof padding === "number") {
		return padding === 0;
	}
	return padding.top === 0 && padding.bottom === 0 && padding.left === 0 && padding.right === 0;
}

export interface PaddedLayoutResult {
	scale: number;
	centerOffsetX: number;
	centerOffsetY: number;
	spriteX: number;
	spriteY: number;
	fullFrameDisplayW: number;
	fullFrameDisplayH: number;
	fullVideoDisplayWidth: number;
	fullVideoDisplayHeight: number;
	croppedDisplayWidth: number;
	croppedDisplayHeight: number;
	cropStartX: number;
	cropStartY: number;
}

/**
 * Effective magnification of the split cover-fit over a contain-fit. The split
 * follow camera clamps panning by this scale, so it can use the overflow the
 * cover fit created. 1 when the region and source aspects already match.
 */
export function getSplitFollowScale(params: {
	stageWidth: number;
	stageHeight: number;
	splitBandFrac: number;
	videoWidth: number;
	videoHeight: number;
}): number {
	const { stageWidth, stageHeight, splitBandFrac, videoWidth, videoHeight } = params;
	const regionHeight = stageHeight * (1 - splitBandFrac);
	if (stageWidth <= 0 || regionHeight <= 0 || videoWidth <= 0 || videoHeight <= 0) return 1;
	const regionAspect = stageWidth / regionHeight;
	const sourceAspect = videoWidth / videoHeight;
	const ratio = regionAspect / sourceAspect;
	return Math.max(ratio, 1 / ratio);
}

export function computePaddedLayout(params: {
	width: number;
	height: number;
	padding: Padding | number;
	frameInsets?: { top: number; right: number; bottom: number; left: number } | null;
	deviceFrame?: DeviceFrame;
	/** Physical frame orientation chosen by the project or manual override. */
	orientation?: DeviceFrameOrientation;
	cropRegion: CropRegion;
	videoWidth: number;
	videoHeight: number;
	/** Fraction of frame height reserved for the split webcam band. Cover-fits the screen into the rest. */
	splitBandFrac?: number;
	/** Cover-fit the screen into the padded frame instead of letterboxing. */
	coverFit?: boolean;
	/** Horizontal content offset in percent of frame width (-50..50). */
	contentOffsetX?: number;
	/** Vertical content offset in percent of frame height (-50..50). */
	contentOffsetY?: number;
}): PaddedLayoutResult {
	const {
		width,
		height,
		padding,
		frameInsets,
		deviceFrame,
		orientation,
		cropRegion,
		videoWidth,
		videoHeight,
		splitBandFrac,
		coverFit,
		contentOffsetX = 0,
		contentOffsetY = 0,
	} = params;

	// Apply asymmetrical padding
	const p =
		typeof padding === "number"
			? { top: padding, bottom: padding, left: padding, right: padding }
			: padding;

	// Padding is a percentage. Linked padding keeps the original 0-100 scaling
	// behavior; advanced vertical padding gets extra range for positioning.
	const isAdvancedPadding = typeof padding !== "number" && padding.linked === false;
	const clampPercent = (v: number, max = 100) => Math.min(max, Math.max(0, v));
	const leftPercent = clampPercent(p.left);
	const rightPercent = clampPercent(p.right);
	const topPercent = clampPercent(p.top, isAdvancedPadding ? ADVANCED_VERTICAL_PADDING_MAX : 100);
	const bottomPercent = clampPercent(
		p.bottom,
		isAdvancedPadding ? ADVANCED_VERTICAL_PADDING_MAX : 100,
	);
	const leftPadFrac = (leftPercent / 100) * PADDING_SCALE_FACTOR;
	const rightPadFrac = (rightPercent / 100) * PADDING_SCALE_FACTOR;
	const topPadFrac = (Math.min(topPercent, 100) / 100) * PADDING_SCALE_FACTOR;
	const bottomPadFrac = (Math.min(bottomPercent, 100) / 100) * PADDING_SCALE_FACTOR;

	const availableFracW = Math.max(0, 1.0 - leftPadFrac - rightPadFrac);
	const availableFracH = Math.max(0, 1.0 - topPadFrac - bottomPadFrac);

	const splitFrac = splitBandFrac && splitBandFrac > 0 && splitBandFrac < 1 ? splitBandFrac : 0;
	const regionHeight = splitFrac ? height * (1 - splitFrac) : height;

	const maxDisplayWidth = width * availableFracW;
	const maxDisplayHeight = splitFrac
		? regionHeight * Math.max(0, 1 - topPadFrac)
		: height * availableFracH;

	const crop = cropRegion;
	const croppedVideoWidth = videoWidth * crop.width;
	const croppedVideoHeight = videoHeight * crop.height;

	const insets =
		frameInsets ??
		getDeviceFrameInsets(
			deviceFrame,
			croppedVideoWidth,
			croppedVideoHeight,
			orientation ?? (videoWidth <= videoHeight ? "portrait" : "landscape"),
		);
	const screenFracW = insets ? 1 - insets.left - insets.right : 1;
	const screenFracH = insets ? 1 - insets.top - insets.bottom : 1;

	const fullFrameVideoW = croppedVideoWidth / screenFracW;
	const fullFrameVideoH = croppedVideoHeight / screenFracH;

	const deviceFrameActive = hasDeviceFrame(deviceFrame);
	const cover = !deviceFrameActive && Boolean(splitFrac || coverFit);
	const scale = cover
		? Math.max(
				fullFrameVideoW > 0 ? maxDisplayWidth / fullFrameVideoW : 0,
				fullFrameVideoH > 0 ? maxDisplayHeight / fullFrameVideoH : 0,
			)
		: Math.min(
				fullFrameVideoW > 0 ? maxDisplayWidth / fullFrameVideoW : 0,
				fullFrameVideoH > 0 ? maxDisplayHeight / fullFrameVideoH : 0,
			);

	const fullVideoDisplayWidth = videoWidth * scale;
	const fullVideoDisplayHeight = videoHeight * scale;
	const croppedDisplayWidth = croppedVideoWidth * scale;
	const croppedDisplayHeight = croppedVideoHeight * scale;

	const fullFrameDisplayW = fullFrameVideoW * scale;
	const fullFrameDisplayH = fullFrameVideoH * scale;

	const availableCenterX = leftPadFrac * width + maxDisplayWidth / 2;
	const availableCenterY = splitFrac
		? topPadFrac * regionHeight + maxDisplayHeight / 2
		: isAdvancedPadding
			? (() => {
					const verticalTravel = Math.max(0, height - fullFrameDisplayH);
					const centeredOffsetY = verticalTravel / 2;
					const directionalOffsetY =
						centeredOffsetY +
						((topPercent - bottomPercent) / ADVANCED_VERTICAL_PADDING_MAX) *
							centeredOffsetY;
					const frameOffsetY = Math.min(verticalTravel, Math.max(0, directionalOffsetY));
					return frameOffsetY + fullFrameDisplayH / 2;
				})()
			: topPadFrac * height + maxDisplayHeight / 2;

	const frameCenterX = availableCenterX - fullFrameDisplayW / 2;
	const frameCenterY = availableCenterY - fullFrameDisplayH / 2;

	const centerOffsetX = insets ? frameCenterX + insets.left * fullFrameDisplayW : frameCenterX;
	const centerOffsetY = insets ? frameCenterY + insets.top * fullFrameDisplayH : frameCenterY;

	// Manual nudge for content that isn't centered the way the user wants
	// (window captures, asymmetrical UI). Percent of the frame, resolution
	// independent so preview and every export path agree.
	const offsetXFrac = Math.min(50, Math.max(-50, contentOffsetX)) / 100;
	const offsetYFrac = Math.min(50, Math.max(-50, contentOffsetY)) / 100;
	const shiftedCenterX = centerOffsetX + offsetXFrac * width;
	const shiftedCenterY = centerOffsetY + offsetYFrac * height;

	const spriteX = shiftedCenterX - crop.x * fullVideoDisplayWidth;
	const spriteY = shiftedCenterY - crop.y * fullVideoDisplayHeight;

	return {
		scale,
		centerOffsetX: shiftedCenterX,
		centerOffsetY: shiftedCenterY,
		spriteX,
		spriteY,
		fullFrameDisplayW,
		fullFrameDisplayH,
		fullVideoDisplayWidth,
		fullVideoDisplayHeight,
		croppedDisplayWidth,
		croppedDisplayHeight,
		cropStartX: crop.x * videoWidth,
		cropStartY: crop.y * videoHeight,
	};
}

interface LayoutParams {
	container: HTMLDivElement;
	app: Application;
	resolution?: number;
	videoSprite: Sprite;
	maskGraphics: Graphics;
	videoElement: HTMLVideoElement;
	cropRegion?: CropRegion;
	lockedVideoDimensions?: { width: number; height: number } | null;
	borderRadius?: number;
	padding?: Padding | number;
	/** Screen insets from the active device frame, used to scale/center the full frame */
	frameInsets?: { top: number; right: number; bottom: number; left: number } | null;
	/** Fraction of frame height reserved for the split webcam band (cover-fit screen above it). */
	splitBandFrac?: number;
	/** Cover-fit the screen into the padded frame instead of letterboxing. */
	coverFit?: boolean;
	/** Horizontal content offset in percent of frame width (-50..50). */
	contentOffsetX?: number;
	/** Vertical content offset in percent of frame height (-50..50). */
	contentOffsetY?: number;
	/** Container whose filter area should track the drawn content mask. */
	filterAreaTarget?: { filterArea?: Rectangle } | null;
	deviceFrame?: DeviceFrame;
	deviceFrameOrientation?: DeviceFrameOrientationSetting;
}

interface LayoutResult {
	orientation: DeviceFrameOrientation;
	stageSize: { width: number; height: number };
	videoSize: { width: number; height: number };
	baseScale: number;
	baseOffset: { x: number; y: number };
	maskRect: {
		x: number;
		y: number;
		width: number;
		height: number;
		sourceCrop?: CropRegion;
	};
	cropBounds: { startX: number; endX: number; startY: number; endY: number };
}

interface VideoContentTarget {
	scale: { set(x: number, y?: number): unknown };
	position: { set(x: number, y?: number): unknown };
}

/**
 * Places the video content on the stage and draws its mask. One implementation
 * for the editor preview and both export renderers so their framing can never
 * drift apart.
 *
 * @returns the scaled corner radius used by the mask.
 */
export function applyVideoContentLayout({
	layout,
	videoSprite,
	maskGraphics,
	filterAreaTarget,
	borderRadius = 0,
	stageSize,
	deviceFrame,
	orientation,
}: {
	layout: PaddedLayoutResult;
	videoSprite: VideoContentTarget;
	maskGraphics: Graphics;
	filterAreaTarget?: { filterArea?: Rectangle } | null;
	borderRadius?: number;
	stageSize: { width: number; height: number };
	deviceFrame?: DeviceFrame;
	orientation?: DeviceFrameOrientation;
}): number {
	videoSprite.scale.set(layout.scale);
	videoSprite.position.set(layout.spriteX, layout.spriteY);

	const scaledBorderRadius = scalePreviewBorderRadius(
		layout.croppedDisplayWidth,
		layout.croppedDisplayHeight,
		borderRadius,
		stageSize,
	);

	const rect = {
		x: layout.centerOffsetX,
		y: layout.centerOffsetY,
		width: layout.croppedDisplayWidth,
		height: layout.croppedDisplayHeight,
	};
	const maskRadius = drawVideoScreenMask(
		maskGraphics,
		deviceFrame,
		rect,
		scaledBorderRadius,
		orientation,
	);

	// The filter area is transformed by the camera container, so it must be the
	// content rect (the mask), not the stage rect: a stage-sized area drifts off
	// the video as soon as the camera pans or zooms and the filter pass then
	// clips the video to a sliver.
	if (filterAreaTarget) {
		filterAreaTarget.filterArea = new Rectangle(rect.x, rect.y, rect.width, rect.height);
	}

	return maskRadius;
}

export function layoutVideoContent(params: LayoutParams): LayoutResult | null {
	const {
		container,
		app,
		resolution,
		videoSprite,
		maskGraphics,
		videoElement,
		cropRegion,
		lockedVideoDimensions,
		borderRadius = 0,
		padding = 0,
		frameInsets,
		splitBandFrac,
		coverFit,
		contentOffsetX,
		contentOffsetY,
		filterAreaTarget,
		deviceFrame,
		deviceFrameOrientation,
	} = params;

	const videoWidth = lockedVideoDimensions?.width || videoElement.videoWidth;
	const videoHeight = lockedVideoDimensions?.height || videoElement.videoHeight;

	if (!videoWidth || !videoHeight) {
		return null;
	}

	const width = container.clientWidth;
	const height = container.clientHeight;

	if (!width || !height) {
		return null;
	}

	app.renderer.resize(width, height, resolution);
	app.canvas.style.width = "100%";
	app.canvas.style.height = "100%";

	const crop = cropRegion || { x: 0, y: 0, width: 1, height: 1 };
	const orientation = resolveDeviceFrameOrientation(deviceFrameOrientation, width / height);
	const layout = computePaddedLayout({
		width,
		height,
		padding,
		frameInsets,
		deviceFrame,
		orientation,
		cropRegion: crop,
		videoWidth,
		videoHeight,
		splitBandFrac,
		coverFit,
		contentOffsetX,
		contentOffsetY,
	});

	applyVideoContentLayout({
		layout,
		videoSprite,
		maskGraphics,
		filterAreaTarget,
		borderRadius,
		stageSize: { width, height },
		deviceFrame,
		orientation,
	});

	return {
		orientation,
		stageSize: { width, height },
		videoSize: { width: videoWidth * crop.width, height: videoHeight * crop.height },
		baseScale: layout.scale,
		baseOffset: { x: layout.spriteX, y: layout.spriteY },
		maskRect: {
			x: layout.centerOffsetX,
			y: layout.centerOffsetY,
			width: layout.croppedDisplayWidth,
			height: layout.croppedDisplayHeight,
			sourceCrop: crop,
		},
		cropBounds: {
			startX: layout.cropStartX,
			endX: layout.cropStartX + videoWidth * crop.width,
			startY: layout.cropStartY,
			endY: layout.cropStartY + videoHeight * crop.height,
		},
	};
}
