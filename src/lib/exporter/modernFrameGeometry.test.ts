import { Graphics } from "pixi.js";
import { describe, expect, it, vi } from "vitest";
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

it("defaults the frame to the chosen output ratio and honors a manual orientation", () => {
	const capture = (config: Record<string, unknown>) => {
		const updateVideoShadowLayout = vi.fn();
		const geometry = new FrameGeometry({
			config: {
				width: 1080,
				height: 1920,
				videoWidth: 1920,
				videoHeight: 1080,
				deviceFrame: "iphone-black",
				cropRegion: { x: 0, y: 0, width: 1, height: 1 },
				...config,
			},
			scene: {
				app: {},
				videoSprite: { scale: { set: vi.fn() }, position: { set: vi.fn() } },
				videoMaskGraphics: new Graphics(),
			},
			shadows: { updateVideoShadowLayout },
		} as unknown as ConstructorParameters<typeof FrameGeometry>[0]);
		geometry.updateLayout();
		return updateVideoShadowLayout.mock.calls[0][0] as {
			maskWidth: number;
			maskHeight: number;
		};
	};
	const automatic = capture({});
	expect(automatic.maskHeight).toBeGreaterThan(automatic.maskWidth);
	const landscape = capture({ deviceFrameOrientation: "landscape" });
	expect(landscape.maskWidth).toBeGreaterThan(landscape.maskHeight);
	const landscapeStagePortraitFrame = capture({
		width: 1920,
		height: 1080,
		deviceFrameOrientation: "portrait",
	});
	expect(landscapeStagePortraitFrame.maskHeight).toBeGreaterThan(
		landscapeStagePortraitFrame.maskWidth,
	);
});

it.each([
	"iphone-black",
	"none",
] as const)("casts the %s shadow around the visible body of a cropped portrait recording", (deviceFrame) => {
	const updateVideoShadowLayout = vi.fn();
	const geometry = new FrameGeometry({
		config: {
			width: 1080,
			height: 920,
			videoWidth: 1206,
			videoHeight: 2622,
			deviceFrame,
			deviceFrameOrientation: "portrait",
			cropRegion: { x: 0, y: 0.2, width: 1, height: 0.1 },
		},
		scene: {
			app: {},
			videoSprite: { scale: { set: vi.fn() }, position: { set: vi.fn() } },
			videoMaskGraphics: new Graphics(),
		},
		shadows: { updateVideoShadowLayout },
	} as unknown as ConstructorParameters<typeof FrameGeometry>[0]);
	geometry.updateLayout();
	const crop = geometry.layoutCache!.maskRect;
	const [shadow] = updateVideoShadowLayout.mock.calls[0];
	if (deviceFrame === "none") {
		expect(shadow).toEqual({
			maskX: crop.x,
			maskY: crop.y,
			maskWidth: crop.width,
			maskHeight: crop.height,
			maskRadius: 0,
		});
	} else {
		expect(shadow.maskWidth).toBeCloseTo(432);
		expect(shadow.maskHeight).toBeCloseTo(904);
		expect(shadow.maskX).toBeCloseTo(324);
		expect(shadow.maskY).toBeCloseTo(8);
		expect(shadow.maskRadius).toBeCloseTo(79);
		expect(crop.height).toBeLessThan(100);
	}
});
