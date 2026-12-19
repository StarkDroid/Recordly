import { describe, expect, it } from "vitest";
import { FrameGeometry } from "./modernFrameGeometry";
import type { FrameRenderContext } from "./modernFrameRenderer";

function createPoint() {
	return {
		x: 0,
		y: 0,
		set(x: number, y: number) {
			this.x = x;
			this.y = y;
		},
	};
}

function createGraphicsMock() {
	return {
		clear() {},
		moveTo() {},
		lineTo() {},
		closePath() {},
		fill() {},
	};
}

function createGeometry(stage: { width: number; height: number }) {
	const scene = {
		app: {},
		videoSprite: { scale: createPoint(), position: createPoint() },
		videoMaskGraphics: createGraphicsMock(),
		videoEffectsContainer: {},
	};
	const config = {
		...stage,
		cropRegion: { x: 0, y: 0, width: 1, height: 1 },
		borderRadius: 4,
		padding: 0,
		videoWidth: 2816,
		videoHeight: 1762,
		webcam: { enabled: true, layout: "overlay" },
	};
	const geometry = new FrameGeometry({
		scene,
		shadows: { updateVideoShadowLayout() {} },
		config,
	} as unknown as Pick<FrameRenderContext, "scene" | "config" | "shadows">);
	return { geometry, scene };
}

describe("FrameGeometry filter area", () => {
	it("filters the content mask, not the stage rect, in portrait frames", () => {
		const stage = { width: 1080, height: 1920 };
		const { geometry, scene } = createGeometry(stage);
		geometry.updateLayout();

		const filterArea = scene.videoEffectsContainer.filterArea as {
			x: number;
			y: number;
			width: number;
			height: number;
		};
		const mask = geometry.layoutCache?.maskRect;
		expect(mask).toBeDefined();
		expect(filterArea).toMatchObject({
			x: mask?.x,
			y: mask?.y,
			width: mask?.width,
			height: mask?.height,
		});
		// The camera transform moves the filter area with the content, so the
		// content rect must still cover the whole stage at the base layout.
		expect(filterArea.x).toBeLessThanOrEqual(0);
		expect(filterArea.y).toBeLessThanOrEqual(0);
		expect(filterArea.x + filterArea.width).toBeGreaterThanOrEqual(stage.width);
		expect(filterArea.y + filterArea.height).toBeGreaterThanOrEqual(stage.height);
	});
});
