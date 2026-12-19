import { describe, expect, it } from "vitest";
import { computePaddedLayout } from "@/components/video-editor/videoPlayback/layoutUtils";
import type { VideoExporterConfig } from "./modernVideoExporterConfig";
import { getNativeStaticLayoutZoomTelemetry } from "./nativeStaticLayoutOverlays";

const stage = { width: 1200, height: 1920 };
const source = { width: 2816, height: 1762 };
const cropRegion = { x: 0, y: 0, width: 1, height: 1 };
const durationMs = 6000;

function createPortraitConfig(): VideoExporterConfig {
	const cursorTelemetry = Array.from({ length: 121 }, (_, i) => {
		const t = (i * durationMs) / 120;
		// Sweep most of the source width, wobbling vertically.
		return {
			timeMs: t,
			cx: 0.5 + 0.42 * Math.sin(t / 900),
			cy: 0.5 + 0.3 * Math.cos(t / 700),
		};
	});
	return {
		...stage,
		frameRate: 30,
		bitrate: 1_000_000,
		videoUrl: "file:///portrait.mp4",
		wallpaper: "#000000",
		cropRegion,
		padding: 0,
		videoWidth: source.width,
		videoHeight: source.height,
		zoomRegions: [
			{
				id: "zoom-1",
				startMs: 500,
				endMs: durationMs,
				depth: 3,
				focus: { cx: 0.5, cy: 0.5 },
				focusSpace: "source",
				mode: "auto",
			},
		],
		cursorTelemetry,
		connectZooms: true,
		zoomInDurationMs: 200,
		zoomOutDurationMs: 300,
		connectedZoomGapMs: 500,
		connectedZoomDurationMs: 1000,
		zoomSmoothness: 0.5,
		zoomClassicMode: false,
		showShadow: false,
		shadowIntensity: 0,
		backgroundBlur: 0,
	} as VideoExporterConfig;
}

describe("native zoom telemetry for a vertical project", () => {
	it("never moves the screen out from under the frame", () => {
		const config = createPortraitConfig();
		const layout = computePaddedLayout({
			...stage,
			padding: 0,
			cropRegion,
			videoWidth: source.width,
			videoHeight: source.height,
		});
		const mask = {
			x: layout.centerOffsetX,
			y: layout.centerOffsetY,
			width: layout.croppedDisplayWidth,
			height: layout.croppedDisplayHeight,
		};
		const totalFrames = Math.ceil((durationMs / 1000) * config.frameRate);
		const samples = getNativeStaticLayoutZoomTelemetry(config, layout, totalFrames);
		expect(samples).toHaveLength(totalFrames);
		for (const sample of samples) {
			const left = mask.x * sample.scale + sample.x;
			const top = mask.y * sample.scale + sample.y;
			const right = left + mask.width * sample.scale;
			const bottom = top + mask.height * sample.scale;
			const message = `t=${sample.timeMs.toFixed(0)} mask=[${left.toFixed(0)},${right.toFixed(0)}]x[${top.toFixed(0)},${bottom.toFixed(0)}]`;
			if (mask.width * sample.scale >= stage.width) {
				expect(left, message).toBeLessThanOrEqual(0.5);
				expect(right, message).toBeGreaterThanOrEqual(stage.width - 0.5);
			} else {
				expect((left + right) / 2, message).toBeCloseTo(stage.width / 2, 0);
			}
			if (mask.height * sample.scale >= stage.height) {
				expect(top, message).toBeLessThanOrEqual(0.5);
				expect(bottom, message).toBeGreaterThanOrEqual(stage.height - 0.5);
			} else {
				expect((top + bottom) / 2, message).toBeCloseTo(stage.height / 2, 0);
			}
		}
	});
});
