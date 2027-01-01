import { expect, test } from "@playwright/test";
import { installDesktopBridge, installDesktopBridgeOverrides } from "./bridge";

function createSineWav(durationSeconds = 1, sampleRate = 8000) {
	const sampleCount = Math.floor(durationSeconds * sampleRate);
	const buffer = Buffer.alloc(44 + sampleCount * 2);
	buffer.write("RIFF", 0);
	buffer.writeUInt32LE(36 + sampleCount * 2, 4);
	buffer.write("WAVE", 8);
	buffer.write("fmt ", 12);
	buffer.writeUInt32LE(16, 16);
	buffer.writeUInt16LE(1, 20);
	buffer.writeUInt16LE(1, 22);
	buffer.writeUInt32LE(sampleRate, 24);
	buffer.writeUInt32LE(sampleRate * 2, 28);
	buffer.writeUInt16LE(2, 32);
	buffer.writeUInt16LE(16, 34);
	buffer.write("data", 36);
	buffer.writeUInt32LE(sampleCount * 2, 40);
	for (let index = 0; index < sampleCount; index++) {
		const amplitude = Math.sin((index / sampleRate) * Math.PI * 2 * 440) * 0.5;
		buffer.writeInt16LE(Math.round(amplitude * 32767), 44 + index * 2);
	}
	return buffer;
}

test("shows the captured microphone waveform on its own timeline track", async ({ page }) => {
	await installDesktopBridge(page, "filmstrip.mp4");
	await installDesktopBridgeOverrides(page, () => {
		const videoPath = `${location.origin}/tests/ui/fixtures/filmstrip.mp4`;
		window.electronAPI.loadCurrentProjectFile = async () => ({
			success: true,
			path: "/projects/captured-audio.recordly",
			project: {
				version: 2,
				videoPath,
				editor: {
					clipRegions: [{ id: "clip-1", startMs: 0, endMs: 6000, speed: 1 }],
				},
			},
		});
	});
	const wav = createSineWav();
	await page.route("**/tests/ui/fixtures/filmstrip.mic.wav", (route) =>
		route.fulfill({ status: 200, contentType: "audio/wav", body: wav }),
	);
	await page.goto("/?windowType=editor");
	await expect(page.locator('[data-variant="clip"]')).toBeVisible({ timeout: 20000 });
	const audioRow = page.locator('[data-timeline-row="row-source-audio-mic"]');
	await expect(audioRow).toBeVisible();
	await expect(audioRow.locator('[data-variant="audio"]')).toHaveCount(1);
	const canvas = audioRow.locator("canvas");
	await expect(canvas).toHaveCount(1);
	await expect
		.poll(() =>
			canvas.evaluate((node: HTMLCanvasElement) => {
				const context = node.getContext("2d");
				if (!context || node.width === 0 || node.height === 0) return false;
				const pixels = context.getImageData(0, 0, node.width, node.height).data;
				for (let index = 3; index < pixels.length; index += 4) {
					if (pixels[index] > 0) return true;
				}
				return false;
			}),
		)
		.toBe(true);
});
