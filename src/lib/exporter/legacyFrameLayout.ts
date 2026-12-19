import { Rectangle } from "pixi.js";
import { computeCameraTransform } from "@/components/video-editor/videoPlayback/cameraTransform";
import { interpolateCursorPosition } from "@/components/video-editor/videoPlayback/cursorPosition";
import { projectCursorPositionToViewport } from "@/components/video-editor/videoPlayback/cursorViewport";
import {
	computePaddedLayout,
	getSplitFollowScale,
	scalePreviewBorderRadius,
} from "@/components/video-editor/videoPlayback/layoutUtils";
import { resolveSceneZoomTarget } from "@/components/video-editor/videoPlayback/sceneMotion";
import {
	getWebcamCoverFit,
	getWebcamSplitBandFrac,
	isWebcamCursorFollowEnabled,
} from "@/components/video-editor/webcamOverlay";
import { drawSquircleOnGraphics } from "@/lib/geometry/squircle";
import type { LegacyFrameRendererContext } from "./legacyFrameRendererContext";

export function updateLayout(
	context: Pick<
		LegacyFrameRendererContext,
		| "app"
		| "videoSprite"
		| "maskGraphics"
		| "videoContainer"
		| "videoEffectsContainer"
		| "config"
		| "layoutCache"
	>,
): void {
	if (!context.app || !context.videoSprite || !context.maskGraphics || !context.videoContainer)
		return;

	const {
		width,
		height,
		cropRegion,
		borderRadius = 0,
		padding = 0,
		videoWidth,
		videoHeight,
	} = context.config;

	const layout = computePaddedLayout({
		width,
		height,
		padding,
		frameInsets: null,
		cropRegion,
		videoWidth,
		videoHeight,
		splitBandFrac: getWebcamSplitBandFrac(context.config.webcam),
		coverFit: getWebcamCoverFit(context.config.webcam, { width, height }),
	});

	context.videoSprite.scale.set(layout.scale);
	context.videoSprite.position.set(layout.spriteX, layout.spriteY);

	context.videoContainer.position.set(0, 0);

	const scaledBorderRadius = scalePreviewBorderRadius(
		layout.croppedDisplayWidth,
		layout.croppedDisplayHeight,
		borderRadius,
		{ width, height },
	);

	context.maskGraphics.clear();
	drawSquircleOnGraphics(context.maskGraphics, {
		x: layout.centerOffsetX,
		y: layout.centerOffsetY,
		width: layout.croppedDisplayWidth,
		height: layout.croppedDisplayHeight,
		radius: scaledBorderRadius,
	});
	context.maskGraphics.fill({ color: 0xffffff });

	// The filter area is transformed by the camera container, so it must be the
	// content rect (the mask), not the stage rect: a stage-sized area drifts off
	// the video as soon as the camera pans or zooms and the filter pass then
	// clips the video to a sliver.
	if (context.videoEffectsContainer) {
		context.videoEffectsContainer.filterArea = new Rectangle(
			layout.centerOffsetX,
			layout.centerOffsetY,
			layout.croppedDisplayWidth,
			layout.croppedDisplayHeight,
		);
	}

	// Cache layout info
	context.layoutCache = {
		stageSize: { width, height },
		videoSize: {
			width: videoWidth * cropRegion.width,
			height: videoHeight * cropRegion.height,
		},
		baseScale: layout.scale,
		baseOffset: { x: layout.spriteX, y: layout.spriteY },
		maskRect: {
			x: layout.centerOffsetX,
			y: layout.centerOffsetY,
			width: layout.croppedDisplayWidth,
			height: layout.croppedDisplayHeight,
			sourceCrop: cropRegion,
		},
	};
}

export function updateAnimationState(
	context: Pick<
		LegacyFrameRendererContext,
		| "cameraContainer"
		| "layoutCache"
		| "config"
		| "cursorFollowCamera"
		| "animationState"
		| "lastContentTimeMs"
		| "springScale"
		| "springX"
		| "springY"
	>,
	timeMs: number,
	cursorTimeMs: number = timeMs,
): number {
	if (!context.cameraContainer || !context.layoutCache) return 0;

	const target = resolveSceneZoomTarget({
		zoomRegions: context.config.zoomRegions,
		timeMs,
		cursorTimeMs,
		connectZooms: context.config.connectZooms,
		zoomInDurationMs: context.config.zoomInDurationMs,
		zoomOutDurationMs: context.config.zoomOutDurationMs,
		connectedZoomGapMs: context.config.connectedZoomGapMs,
		connectedZoomDurationMs: context.config.connectedZoomDurationMs,
		zoomClassicMode: context.config.zoomClassicMode,
		cursorTelemetry: context.config.cursorTelemetry,
		cursorFollowCamera: context.cursorFollowCamera,
		sourceCrop: context.config.cropRegion,
		stageSize: context.layoutCache.stageSize,
		baseMask: context.layoutCache.maskRect,
		lockCursorToCenter:
			context.layoutCache.stageSize.height > context.layoutCache.stageSize.width,
		coverFollowScale: isWebcamCursorFollowEnabled(context.config.webcam, {
			width: context.layoutCache.stageSize.width,
			height: context.layoutCache.stageSize.height,
		})
			? getSplitFollowScale({
					stageWidth: context.layoutCache.stageSize.width,
					stageHeight: context.layoutCache.stageSize.height,
					splitBandFrac: getWebcamSplitBandFrac(context.config.webcam) ?? 0,
					videoWidth: context.layoutCache.videoSize.width,
					videoHeight: context.layoutCache.videoSize.height,
				})
			: undefined,
	});

	const state = context.animationState;

	const prevScale = state.appliedScale;
	const prevX = state.x;
	const prevY = state.y;

	state.scale = target.scale;
	state.focusX = target.focus.cx;
	state.focusY = target.focus.cy;
	state.progress = target.progress;

	const deltaMs =
		context.lastContentTimeMs !== null ? timeMs - context.lastContentTimeMs : 1000 / 60;
	context.lastContentTimeMs = timeMs;
	const cursorPosition = interpolateCursorPosition(
		context.config.cursorTelemetry ?? [],
		cursorTimeMs,
	);
	const projectedCursor = cursorPosition
		? projectCursorPositionToViewport(cursorPosition, context.config.cropRegion)
		: null;
	const transform = computeCameraTransform({
		target,
		stageSize: context.layoutCache.stageSize,
		baseMask: context.layoutCache.maskRect,
		springScale: context.springScale,
		springX: context.springX,
		springY: context.springY,
		deltaMs,
		snap: context.config.zoomClassicMode,
		zoomSmoothness: context.config.zoomSmoothness,
		cursor:
			projectedCursor && projectedCursor.visible
				? { cx: projectedCursor.cx, cy: projectedCursor.cy }
				: null,
		center: getWebcamCoverFit(context.config.webcam, {
			width: context.layoutCache.stageSize.width,
			height: context.layoutCache.stageSize.height,
		})
			? {
					x: context.layoutCache.maskRect.x + context.layoutCache.maskRect.width / 2,
					y: context.layoutCache.maskRect.y + context.layoutCache.maskRect.height / 2,
				}
			: undefined,
		tuning: {
			stiffnessMultiplier: context.config.cameraSpringStiffnessMultiplier,
			dampingMultiplier: context.config.cameraSpringDampingMultiplier,
			massMultiplier: context.config.cameraSpringMassMultiplier,
		},
	});
	state.appliedScale = transform.scale;
	state.x = transform.x;
	state.y = transform.y;

	return Math.max(
		Math.abs(state.appliedScale - prevScale),
		Math.abs(state.x - prevX) / Math.max(1, context.layoutCache.stageSize.width),
		Math.abs(state.y - prevY) / Math.max(1, context.layoutCache.stageSize.height),
	);
}
