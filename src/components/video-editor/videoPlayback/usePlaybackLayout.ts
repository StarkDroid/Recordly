import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { toast } from "@/components/ui/toast";
import { translate } from "@/i18n/runtime";
import { enablePitchPreservingPlayback } from "@/lib/mediaTiming";
import { DeviceFrameBackdrop, DeviceFrameOverlay } from "../deviceFrameOverlay";
import { type ZoomDepth, type ZoomFocus, type ZoomRegion } from "../types";
import { getWebcamSplitBandFrac } from "../webcamOverlay";
import { clampFocusToStage as clampFocusToStageUtil } from "./focusUtils";
import { layoutVideoContent as layoutVideoContentUtil } from "./layoutUtils";
import { updateOverlayIndicator } from "./overlayUtils";
import type { PlaybackProps } from "./playbackProps";
import type { usePlaybackState } from "./usePlaybackState";
import type { usePlaybackWebcamLayout } from "./usePlaybackWebcamLayout";
export type usePlaybackLayoutInput = Pick<
	ReturnType<typeof usePlaybackState> &
		ReturnType<typeof usePlaybackWebcamLayout> &
		PlaybackProps,
	| "stageSizeRef"
	| "overlayRef"
	| "focusIndicatorRef"
	| "baseMaskRef"
	| "isPlayingRef"
	| "appRef"
	| "videoEffectsContainerRef"
	| "zoomBlurFilterRef"
	| "motionBlurFilterRef"
	| "cursorOverlayRef"
	| "containerRef"
	| "updatePreviewTextureRef"
	| "videoSpriteRef"
	| "maskGraphicsRef"
	| "videoRef"
	| "cameraContainerRef"
	| "lockedVideoDimensionsRef"
	| "setPreviewViewportWidth"
	| "videoSizeRef"
	| "baseScaleRef"
	| "baseOffsetRef"
	| "setAnnotationRecordingRect"
	| "cropBoundsRef"
	| "selectedZoomIdRef"
	| "zoomRegionsRef"
	| "applyWebcamBubbleLayout"
	| "webcamLayout"
	| "webcamSplitHeight"
	| "webcamCoverFit"
	| "webcam"
	| "animationStateRef"
	| "annotationFrameStore"
	| "motionBlurStateRef"
	| "cropRegion"
	| "deviceFrame"
	| "deviceFrameOrientation"
	| "borderRadius"
	| "padding"
	| "contentOffsetX"
	| "contentOffsetY"
	| "volume"
	| "previewResolutionScale"
	| "layoutVideoContentRef"
	| "selectedZoomId"
	| "zoomRegions"
>;
export function usePlaybackLayout(input: usePlaybackLayoutInput) {
	const {
		stageSizeRef,
		overlayRef,
		focusIndicatorRef,
		baseMaskRef,
		isPlayingRef,
		appRef,
		videoEffectsContainerRef,
		zoomBlurFilterRef,
		motionBlurFilterRef,
		cursorOverlayRef,
		containerRef,
		updatePreviewTextureRef,
		videoSpriteRef,
		maskGraphicsRef,
		videoRef,
		cameraContainerRef,
		lockedVideoDimensionsRef,
		setPreviewViewportWidth,
		videoSizeRef,
		baseScaleRef,
		baseOffsetRef,
		setAnnotationRecordingRect,
		cropBoundsRef,
		selectedZoomIdRef,
		zoomRegionsRef,
		applyWebcamBubbleLayout,
		webcamLayout,
		webcamSplitHeight,
		webcamCoverFit,
		webcam,
		animationStateRef,
		annotationFrameStore,
		motionBlurStateRef,
		cropRegion,
		deviceFrame,
		deviceFrameOrientation,
		borderRadius,
		padding,
		contentOffsetX,
		contentOffsetY,
		volume,
		previewResolutionScale,
		layoutVideoContentRef,
		selectedZoomId,
		zoomRegions,
	} = input;

	// Pixi rounds buffer pixels at fractional resolution. Keep the previous
	// layout size in CSS pixels for camera translation during a viewport resize.
	const bezelRef = useRef<DeviceFrameOverlay | null>(null);
	const bezelBackdropRef = useRef<DeviceFrameBackdrop | null>(null);
	const bezelGeneration = useRef(0);
	const laidOutStageSizeRef = useRef({ width: 0, height: 0 });

	const previewResolutionScaleRef = useRef(previewResolutionScale);

	const clampFocusToStage = useCallback(
		(focus: ZoomFocus, depth: ZoomDepth) => {
			return clampFocusToStageUtil(focus, depth, stageSizeRef.current);
		},
		[stageSizeRef],
	);

	const updateOverlayForRegion = useCallback(
		(region: ZoomRegion | null, focusOverride?: ZoomFocus) => {
			const overlayEl = overlayRef.current;
			const indicatorEl = focusIndicatorRef.current;

			if (!overlayEl || !indicatorEl) {
				return;
			}

			// Update stage size from overlay dimensions
			const stageWidth = overlayEl.clientWidth;
			const stageHeight = overlayEl.clientHeight;
			if (stageWidth && stageHeight) {
				stageSizeRef.current = { width: stageWidth, height: stageHeight };
			}

			updateOverlayIndicator({
				overlayEl,
				indicatorEl,
				region,
				focusOverride,
				baseMask: baseMaskRef.current,
				isPlaying: isPlayingRef.current,
			});
		},
		[overlayRef, focusIndicatorRef, stageSizeRef, baseMaskRef, isPlayingRef],
	);

	const syncPreviewMotionBlurQuality = useCallback(() => {
		const app = appRef.current;
		const zoomBlurFilter = zoomBlurFilterRef.current;
		const motionBlurFilter = motionBlurFilterRef.current;

		if (!app || !motionBlurFilter || !zoomBlurFilter) {
			return;
		}

		const filterResolution = app.renderer.resolution;

		motionBlurFilter.resolution = filterResolution;
		zoomBlurFilter.resolution = filterResolution;
		cursorOverlayRef.current?.setFilterResolution(filterResolution);
	}, [appRef, zoomBlurFilterRef, motionBlurFilterRef, cursorOverlayRef]);

	const layoutVideoContent = useCallback(() => {
		const container = containerRef.current;
		const app = appRef.current;
		const videoSprite = videoSpriteRef.current;
		const maskGraphics = maskGraphicsRef.current;
		const videoElement = videoRef.current;
		const cameraContainer = cameraContainerRef.current;
		const videoEffectsContainer = videoEffectsContainerRef.current;

		if (
			!container ||
			!app ||
			!videoSprite ||
			!maskGraphics ||
			!videoElement ||
			!cameraContainer ||
			!videoEffectsContainer
		) {
			return;
		}

		// Lock video dimensions on first layout to prevent resize issues
		if (
			!lockedVideoDimensionsRef.current &&
			videoElement.videoWidth > 0 &&
			videoElement.videoHeight > 0
		) {
			lockedVideoDimensionsRef.current = {
				width: videoElement.videoWidth,
				height: videoElement.videoHeight,
			};
		}

		const { width: previousWidth, height: previousHeight } = laidOutStageSizeRef.current;
		const result = layoutVideoContentUtil({
			container,
			app,
			videoSprite,
			maskGraphics,
			videoElement,
			cropRegion,
			lockedVideoDimensions: lockedVideoDimensionsRef.current,
			borderRadius,
			padding,
			contentOffsetX,
			contentOffsetY,
			frameInsets: null,
			splitBandFrac: getWebcamSplitBandFrac(webcam),
			coverFit: webcamCoverFit || container.clientHeight > container.clientWidth,
			deviceFrame,
			deviceFrameOrientation,
			resolution: (window.devicePixelRatio || 1) * previewResolutionScaleRef.current,
			filterAreaTarget: videoEffectsContainerRef.current,
		});

		if (result) {
			const generation = ++bezelGeneration.current;
			if (deviceFrame === "none") {
				if (bezelRef.current && !bezelRef.current.destroyed) bezelRef.current.destroy();
				bezelRef.current = null;
				if (bezelBackdropRef.current && !bezelBackdropRef.current.destroyed)
					bezelBackdropRef.current.destroy();
				bezelBackdropRef.current = null;
			} else {
				if (!bezelBackdropRef.current || bezelBackdropRef.current.destroyed) {
					bezelBackdropRef.current = new DeviceFrameBackdrop();
				}
				const backdrop = bezelBackdropRef.current;
				if (backdrop.parent !== app.stage) {
					if (backdrop.parent) backdrop.parent.removeChild(backdrop);
					app.stage.addChildAt(backdrop, app.stage.getChildIndex(cameraContainer));
				}
				if (
					!bezelRef.current ||
					bezelRef.current.destroyed ||
					bezelRef.current.parent !== app.stage
				) {
					if (bezelRef.current && !bezelRef.current.destroyed) {
						bezelRef.current.parent?.removeChild(bezelRef.current);
					}
					bezelRef.current = new DeviceFrameOverlay();
					app.stage.addChildAt(
						bezelRef.current,
						app.stage.getChildIndex(cameraContainer) + 1,
					);
				}
				const bezel = bezelRef.current;
				const orientation = result.orientation;
				backdrop.layout(deviceFrame, result.maskRect, orientation, result.stageSize);
				void bezel
					.load(deviceFrame)
					.then(() => {
						if (
							bezel.destroyed ||
							generation !== bezelGeneration.current ||
							appRef.current !== app
						)
							return;
						bezel.layout(deviceFrame, result.maskRect, orientation);
						if (!app.ticker.started) app.render();
					})
					.catch(() => {
						if (!bezel.destroyed && generation === bezelGeneration.current)
							toast.error(translate("settings.deviceFrame.loadError"));
					});
			}
			const { width, height } = result.stageSize;
			if (
				previousWidth > 0 &&
				previousHeight > 0 &&
				(width !== previousWidth || height !== previousHeight)
			) {
				// The paused camera stores translation in viewport pixels. Keep its
				// framing when layout changes before another media frame is composed.
				const widthRatio = width / previousWidth;
				const heightRatio = height / previousHeight;
				const x = cameraContainer.x * widthRatio;
				const y = cameraContainer.y * heightRatio;
				cameraContainer.position.set(x, y);
				animationStateRef.current.x = x;
				animationStateRef.current.y = y;
				motionBlurStateRef.current.prevCamX *= widthRatio;
				motionBlurStateRef.current.prevCamY *= heightRatio;
				const frame = annotationFrameStore.getSnapshot();
				annotationFrameStore.publish({
					...frame,
					transform: { scale: cameraContainer.scale.x, x, y },
				});
			}
			laidOutStageSizeRef.current = result.stageSize;
			stageSizeRef.current = result.stageSize;
			setPreviewViewportWidth((current) =>
				Math.abs(current - result.stageSize.width) < 0.5 ? current : result.stageSize.width,
			);
			syncPreviewMotionBlurQuality();
			videoSizeRef.current = result.videoSize;
			baseScaleRef.current = result.baseScale;
			baseOffsetRef.current = result.baseOffset;
			const renderResolution = app.renderer.resolution || window.devicePixelRatio || 1;
			baseMaskRef.current = {
				...result.maskRect,
				renderWidth: result.maskRect.width * renderResolution,
				renderHeight: result.maskRect.height * renderResolution,
			};
			setAnnotationRecordingRect((current) => {
				if (
					Math.abs(current.x - result.maskRect.x) < 0.1 &&
					Math.abs(current.y - result.maskRect.y) < 0.1 &&
					Math.abs(current.width - result.maskRect.width) < 0.1 &&
					Math.abs(current.height - result.maskRect.height) < 0.1
				) {
					return current;
				}

				return {
					x: result.maskRect.x,
					y: result.maskRect.y,
					width: result.maskRect.width,
					height: result.maskRect.height,
				};
			});
			cropBoundsRef.current = result.cropBounds;

			// Layout updates the media geometry, not the composed camera pose.
			// In particular, a ResizeObserver notification while paused must not
			// replace the exported spring position with an unzoomed frame.

			const selectedId = selectedZoomIdRef.current;
			const activeRegion = selectedId
				? (zoomRegionsRef.current.find((region) => region.id === selectedId) ?? null)
				: null;

			updateOverlayForRegion(activeRegion);
			applyWebcamBubbleLayout(animationStateRef.current.appliedScale || 1);
			// Crop geometry and source privacy coordinates must become visible together.
			updatePreviewTextureRef.current?.();
			if (!app.ticker.started) app.render();
		}
	}, [
		updateOverlayForRegion,
		cropRegion,
		deviceFrame,
		deviceFrameOrientation,
		borderRadius,
		padding,
		contentOffsetX,
		contentOffsetY,
		webcamLayout,
		webcamSplitHeight,
		webcamCoverFit,
		webcam,
		applyWebcamBubbleLayout,
		syncPreviewMotionBlurQuality,
		videoEffectsContainerRef,
		containerRef,
		appRef,
		updatePreviewTextureRef,
		videoSpriteRef,
		maskGraphicsRef,
		videoRef,
		cameraContainerRef,
		videoEffectsContainerRef,
		lockedVideoDimensionsRef,
		stageSizeRef,
		setPreviewViewportWidth,
		videoSizeRef,
		baseScaleRef,
		baseOffsetRef,
		baseMaskRef,
		setAnnotationRecordingRect,
		cropBoundsRef,
		selectedZoomIdRef,
		zoomRegionsRef,
		animationStateRef,
		annotationFrameStore,
		motionBlurStateRef,
	]);

	useLayoutEffect(() => {
		if (previewResolutionScaleRef.current === previewResolutionScale) return;
		previewResolutionScaleRef.current = previewResolutionScale;
		layoutVideoContent();
	}, [layoutVideoContent, previewResolutionScale]);

	useEffect(() => {
		const video = videoRef.current;
		if (!video) return;

		enablePitchPreservingPlayback(video);
		const nextVolume = Math.max(0, Math.min(1, volume));
		video.volume = nextVolume;
		video.muted = nextVolume <= 0.001;
	}, [volume, videoRef]);

	useEffect(() => {
		layoutVideoContentRef.current = layoutVideoContent;
	}, [layoutVideoContent, layoutVideoContentRef]);

	// Always re-run geometric layout when layout props change, even if frame sprite isn't reloaded.
	useEffect(() => {
		layoutVideoContent();
	}, [layoutVideoContent]);

	const selectedZoom = useMemo(() => {
		if (!selectedZoomId) return null;
		return zoomRegions.find((region) => region.id === selectedZoomId) ?? null;
	}, [zoomRegions, selectedZoomId]);
	return {
		clampFocusToStage,
		updateOverlayForRegion,
		syncPreviewMotionBlurQuality,
		layoutVideoContent,
		selectedZoom,
	};
}
