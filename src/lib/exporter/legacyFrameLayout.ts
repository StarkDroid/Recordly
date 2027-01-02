import {
	hasDeviceFrame,
	resolveDeviceFrameOrientation,
} from "@/components/video-editor/deviceFrame";
import { computeCameraTransform } from "@/components/video-editor/videoPlayback/cameraTransform";
import { interpolateCursorPosition } from "@/components/video-editor/videoPlayback/cursorPosition";
import { projectCursorPositionToViewport } from "@/components/video-editor/videoPlayback/cursorViewport";
import {
	applyVideoContentLayout,
	computePaddedLayout,
	getSplitFollowScale,
} from "@/components/video-editor/videoPlayback/layoutUtils";
import { resolveSceneZoomTarget } from "@/components/video-editor/videoPlayback/sceneMotion";
import {
	getWebcamCoverFit,
	getWebcamSplitBandFrac,
	isWebcamCursorFollowEnabled,
} from "@/components/video-editor/webcamOverlay";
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
		| "cameraContainer"
		| "deviceFrameOverlay"
		| "deviceFrameBackdrop"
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

	const orientation = resolveDeviceFrameOrientation(
		context.config.deviceFrameOrientation,
		width / height,
	);
	const layout = computePaddedLayout({
		width,
		height,
		padding,
		frameInsets: null,
		deviceFrame: context.config.deviceFrame,
		orientation,
		cropRegion,
		videoWidth,
		videoHeight,
		splitBandFrac: getWebcamSplitBandFrac(context.config.webcam),
		coverFit: getWebcamCoverFit(context.config.webcam, { width, height }),
		contentOffsetX: context.config.contentOffsetX,
		contentOffsetY: context.config.contentOffsetY,
	});
	applyVideoContentLayout({
		layout,
		videoSprite: context.videoSprite,
		maskGraphics: context.maskGraphics,
		filterAreaTarget: context.videoEffectsContainer,
		borderRadius,
		stageSize: { width, height },
		deviceFrame: context.config.deviceFrame,
		orientation,
	});

	context.videoContainer.position.set(0, 0);

	const deviceFrame = context.config.deviceFrame;
	if (deviceFrame && deviceFrame !== "none") {
		const rect = {
			x: layout.centerOffsetX,
			y: layout.centerOffsetY,
			width: layout.croppedDisplayWidth,
			height: layout.croppedDisplayHeight,
		};
		context.deviceFrameBackdrop?.layout(deviceFrame, rect, orientation, {
			width,
			height,
		});
		context.deviceFrameOverlay?.layout(deviceFrame, rect, orientation);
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
	const deviceFrameActive = hasDeviceFrame(context.config.deviceFrame);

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
			!deviceFrameActive &&
			context.layoutCache.stageSize.height > context.layoutCache.stageSize.width,
		coverFollowScale:
			!deviceFrameActive &&
			isWebcamCursorFollowEnabled(context.config.webcam, {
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
		center:
			!deviceFrameActive &&
			getWebcamCoverFit(context.config.webcam, {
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
