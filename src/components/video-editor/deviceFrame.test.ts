import { Graphics } from "pixi.js";
import { describe, expect, it } from "vitest";
import {
	drawDeviceFrameBackdrop,
	drawDeviceFrameLetterbox,
	drawVideoScreenMask,
	getDeviceFrameGeometry,
	getDeviceFrameInsets,
	normalizeDeviceFrameOrientation,
	resolveDeviceFrameOrientation,
} from "./deviceFrame";
import { computePaddedLayout } from "./videoPlayback/layoutUtils";

describe("device frame orientation", () => {
	it("defaults to the chosen frame ratio and accepts a manual override", () => {
		expect(resolveDeviceFrameOrientation("auto", 9 / 16)).toBe("portrait");
		expect(resolveDeviceFrameOrientation("auto", 1)).toBe("landscape");
		expect(resolveDeviceFrameOrientation("auto", 16 / 9)).toBe("landscape");
		expect(resolveDeviceFrameOrientation("landscape", 9 / 16)).toBe("landscape");
		expect(resolveDeviceFrameOrientation("portrait", 16 / 9)).toBe("portrait");
		expect(normalizeDeviceFrameOrientation("portrait")).toBe("portrait");
		expect(normalizeDeviceFrameOrientation("invalid")).toBe("auto");
	});

	it("uses the resolved orientation for the frame layout and mask", () => {
		const landscapeVideo = {
			width: 1080,
			height: 1920,
			padding: 0,
			videoWidth: 1920,
			videoHeight: 1080,
			cropRegion: { x: 0, y: 0, width: 1, height: 1 },
			deviceFrame: "iphone-black" as const,
		};
		const portraitLayout = computePaddedLayout({
			...landscapeVideo,
			orientation: "portrait",
		});
		const landscapeLayout = computePaddedLayout({
			...landscapeVideo,
			orientation: "landscape",
		});
		const portraitGeometry = getDeviceFrameGeometry(
			"iphone-black",
			{
				x: portraitLayout.centerOffsetX,
				y: portraitLayout.centerOffsetY,
				width: portraitLayout.croppedDisplayWidth,
				height: portraitLayout.croppedDisplayHeight,
			},
			"portrait",
		)!;
		const landscapeGeometry = getDeviceFrameGeometry(
			"iphone-black",
			{
				x: landscapeLayout.centerOffsetX,
				y: landscapeLayout.centerOffsetY,
				width: landscapeLayout.croppedDisplayWidth,
				height: landscapeLayout.croppedDisplayHeight,
			},
			"landscape",
		)!;
		expect(portraitGeometry.portrait).toBe(true);
		expect(portraitGeometry.bounds.height).toBeGreaterThan(portraitGeometry.bounds.width);
		expect(landscapeGeometry.portrait).toBe(false);
		expect(landscapeGeometry.bounds.width).toBeGreaterThan(landscapeGeometry.bounds.height);
	});
});

describe("photographic device frame composition", () => {
	it.each([
		"iphone-black",
		"iphone-silver",
	] as const)("fits the complete %s photo at zero padding without stretching a crop", (frame) => {
		for (const [videoWidth, videoHeight] of [
			[1206, 2622],
			[2622, 1206],
		]) {
			for (const cropRegion of [
				{ x: 0, y: 0, width: 1, height: 1 },
				{ x: 0.1, y: 0.1, width: 0.8, height: 0.15 },
			]) {
				const layout = computePaddedLayout({
					width: 1080,
					height: 1080,
					padding: 0,
					videoWidth,
					videoHeight,
					cropRegion,
					deviceFrame: frame,
				});
				const screen = {
					x: layout.centerOffsetX,
					y: layout.centerOffsetY,
					width: layout.croppedDisplayWidth,
					height: layout.croppedDisplayHeight,
				};
				const geometry = getDeviceFrameGeometry(
					frame,
					screen,
					videoWidth <= videoHeight ? "portrait" : "landscape",
				)!;
				expect(screen.width / screen.height).toBeCloseTo(
					(videoWidth * cropRegion.width) / (videoHeight * cropRegion.height),
				);
				expect(layout.spriteX + videoWidth * cropRegion.x * layout.scale).toBeCloseTo(
					screen.x,
				);
				expect(layout.spriteY + videoHeight * cropRegion.y * layout.scale).toBeCloseTo(
					screen.y,
				);
				expect(geometry.bounds.width / geometry.bounds.height).toBeCloseTo(
					videoWidth <= videoHeight ? 450 / 920 : 920 / 450,
				);
				for (const rect of [geometry.bounds, geometry.body, ...geometry.buttons]) {
					expect(rect.x).toBeGreaterThanOrEqual(-0.000001);
					expect(rect.y).toBeGreaterThanOrEqual(-0.000001);
					expect(rect.x + rect.width).toBeLessThanOrEqual(1080.000001);
					expect(rect.y + rect.height).toBeLessThanOrEqual(1080.000001);
				}
			}
		}
	});

	it("matches the physical iPhone capture to the photo screen without letterboxing", () => {
		const content = { x: 100, y: 100, width: 1206, height: 2622 };
		const geometry = getDeviceFrameGeometry("iphone-black", content)!;
		expect(geometry.screen).toEqual(content);
		expect(geometry.scale).toBe(3);
		expect(geometry.bounds).toEqual({ x: 28, y: 31, width: 1350, height: 2760 });
		const graphics = new Graphics();
		drawDeviceFrameLetterbox(graphics, "iphone-black", content);
		expect(graphics.context.instructions).toHaveLength(0);
		graphics.destroy();
	});

	it("retains portrait hardware for a wide crop and never reveals pixels outside the crop", () => {
		const content = { x: 24, y: 350, width: 402, height: 220 };
		const geometry = getDeviceFrameGeometry("iphone-black", content, "portrait")!;
		expect(geometry.screen).toEqual({ x: 24, y: 23, width: 402, height: 874 });
		const mask = new Graphics();
		const bars = new Graphics();
		drawVideoScreenMask(mask, "iphone-black", content, 0, "portrait");
		drawDeviceFrameLetterbox(bars, "iphone-black", content, "portrait");
		for (const point of [
			{ x: 225, y: 30 },
			{ x: 225, y: 349 },
			{ x: 225, y: 571 },
			{ x: 225, y: 890 },
		]) {
			expect(mask.context.containsPoint(point)).toBe(false);
			expect(bars.context.containsPoint(point)).toBe(true);
		}
		expect(mask.context.containsPoint({ x: 25, y: 460 })).toBe(true);
		expect(bars.context.containsPoint({ x: 25, y: 460 })).toBe(false);
		expect(bars.context.containsPoint({ x: 24, y: 23 })).toBe(false);
		mask.destroy();
		bars.destroy();
	});

	it("clips only the physical aperture corners when the recording fills the screen", () => {
		const content = { x: 24, y: 23, width: 402, height: 874 };
		const mask = new Graphics();
		drawVideoScreenMask(mask, "iphone-black", content, 0);
		for (const point of [
			{ x: 225, y: 24 },
			{ x: 225, y: 55 },
			{ x: 25, y: 460 },
			{ x: 225, y: 896 },
		])
			expect(mask.context.containsPoint(point)).toBe(true);
		expect(mask.context.containsPoint({ x: 24, y: 23 })).toBe(false);
		expect(mask.context.containsPoint({ x: 23, y: 460 })).toBe(false);
		mask.destroy();
	});

	it.each([
		{ width: 1080, height: 1920, orientation: "portrait" as const },
		{ width: 1920, height: 1080, orientation: "landscape" as const },
	])(
		"keeps the entire $orientation device frame inside a $width x $height frame at zero padding",
		({ width, height, orientation }) => {
			const layout = computePaddedLayout({
				width,
				height,
				padding: 0,
				videoWidth: 1920,
				videoHeight: 1080,
				cropRegion: { x: 0, y: 0, width: 1, height: 1 },
				deviceFrame: "iphone-black",
				orientation,
				// Vertical frames normally cover-fit the screen; a device frame must
				// still contain the complete photograph instead of cropping it.
				coverFit: width < height,
			});
			const geometry = getDeviceFrameGeometry(
				"iphone-black",
				{
					x: layout.centerOffsetX,
					y: layout.centerOffsetY,
					width: layout.croppedDisplayWidth,
					height: layout.croppedDisplayHeight,
				},
				orientation,
			)!;
			expect(geometry.bounds.x).toBeGreaterThanOrEqual(-0.0001);
			expect(geometry.bounds.y).toBeGreaterThanOrEqual(-0.0001);
			expect(geometry.bounds.x + geometry.bounds.width).toBeLessThanOrEqual(width + 0.0001);
			expect(geometry.bounds.y + geometry.bounds.height).toBeLessThanOrEqual(height + 0.0001);
			if (width < height) expect(geometry.bounds.height).toBeCloseTo(height, 1);
			else expect(geometry.bounds.width).toBeCloseTo(width, 1);
		},
	);

	it("fills a vertical stage behind the frame and keeps horizontal backgrounds clear", () => {
		const portrait = new Graphics();
		const landscape = new Graphics();
		const content = { x: 0, y: 0, width: 300, height: 168 };
		expect(
			drawDeviceFrameBackdrop(
				portrait,
				"iphone-black",
				content,
				"portrait",
				{ width: 336, height: 597 },
			),
		).toBe(true);
		expect(portrait.context.containsPoint({ x: 1, y: 1 })).toBe(true);
		drawDeviceFrameBackdrop(
			landscape,
			"iphone-black",
			{ x: 200, y: 100, width: 300, height: 168 },
			"landscape",
			{ width: 1012, height: 570 },
		);
		expect(landscape.context.containsPoint({ x: 1, y: 1 })).toBe(false);
		portrait.destroy();
		landscape.destroy();
	});

	it("leaves None geometry unchanged", () => {
		expect(getDeviceFrameInsets("none", 300, 650)).toBeNull();
		expect(
			getDeviceFrameGeometry(undefined, { x: 0, y: 0, width: 300, height: 650 }),
		).toBeNull();
		const without = computePaddedLayout({
			width: 1080,
			height: 1080,
			padding: 0,
			videoWidth: 1206,
			videoHeight: 2622,
			cropRegion: { x: 0, y: 0, width: 1, height: 1 },
		});
		const none = computePaddedLayout({
			width: 1080,
			height: 1080,
			padding: 0,
			videoWidth: 1206,
			videoHeight: 2622,
			cropRegion: { x: 0, y: 0, width: 1, height: 1 },
			deviceFrame: "none",
		});
		expect(none).toEqual(without);
	});
});
