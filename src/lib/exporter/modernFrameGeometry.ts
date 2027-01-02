import {
	getDeviceFrameGeometry,
	resolveDeviceFrameOrientation,
} from "@/components/video-editor/deviceFrame";
import {
	applyVideoContentLayout,
	computePaddedLayout,
} from "@/components/video-editor/videoPlayback/layoutUtils";
import { getWebcamCoverFit, getWebcamSplitBandFrac } from "@/components/video-editor/webcamOverlay";
import type { FrameRenderContext } from "./modernFrameRenderer";
import type { LayoutCache } from "./modernFrameTypes";

/** Owns geometry resources for one export renderer. */
export class FrameGeometry {
	constructor(
		private readonly context: Pick<FrameRenderContext, "scene" | "config" | "shadows">,
	) {}

	layoutCache: LayoutCache | null = null;

	updateLayout(): void {
		if (
			!this.context.scene.app ||
			!this.context.scene.videoSprite ||
			!this.context.scene.videoMaskGraphics
		)
			return;

		const {
			width,
			height,
			cropRegion,
			borderRadius = 0,
			padding = 0,
			videoWidth,
			videoHeight,
		} = this.context.config;

		const orientation = resolveDeviceFrameOrientation(
			this.context.config.deviceFrameOrientation,
			width / height,
		);
		const layout = computePaddedLayout({
			width,
			height,
			padding,
			frameInsets: null,
			deviceFrame: this.context.config.deviceFrame,
			orientation,
			cropRegion,
			videoWidth,
			videoHeight,
			splitBandFrac: getWebcamSplitBandFrac(this.context.config.webcam),
			coverFit: getWebcamCoverFit(this.context.config.webcam, { width, height }),
			contentOffsetX: this.context.config.contentOffsetX,
			contentOffsetY: this.context.config.contentOffsetY,
		});

		const rect = {
			x: layout.centerOffsetX,
			y: layout.centerOffsetY,
			width: layout.croppedDisplayWidth,
			height: layout.croppedDisplayHeight,
		};
		const deviceFrame = this.context.config.deviceFrame;
		const maskRadius = applyVideoContentLayout({
			layout,
			videoSprite: this.context.scene.videoSprite,
			maskGraphics: this.context.scene.videoMaskGraphics,
			filterAreaTarget: this.context.scene.videoEffectsContainer,
			borderRadius,
			stageSize: { width, height },
			deviceFrame,
			orientation,
		});
		if (deviceFrame && deviceFrame !== "none") {
			this.context.scene.deviceFrameOverlay?.layout(deviceFrame, rect, orientation);
			this.context.scene.deviceFrameBackdrop?.layout(deviceFrame, rect, orientation, {
				width,
				height,
			});
		}

		const frame = getDeviceFrameGeometry(deviceFrame, rect, orientation);
		const shadow = frame?.body ?? rect;
		this.context.shadows.updateVideoShadowLayout({
			maskX: shadow.x,
			maskY: shadow.y,
			maskWidth: shadow.width,
			maskHeight: shadow.height,
			maskRadius: frame?.radius ?? maskRadius,
		});

		this.layoutCache = {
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
}
