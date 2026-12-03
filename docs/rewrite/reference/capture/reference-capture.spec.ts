// Reference screenshot harness for the legacy Electron/React app.
//
// This file is stored here for the record. To run it, copy it into the
// reference tree so that the relative imports resolve:
//
//   Copy-Item E:\Recordly-rewrite\docs\rewrite\reference\capture\reference-capture.spec.ts `
//     E:\Recordly\tests\ui\zz-reference-capture.spec.ts
//   cd E:\Recordly
//   npx playwright test tests/ui/zz-reference-capture.spec.ts --workers=1
//
// It imports the reference bridge from tests/ui/bridge.ts and writes into
// docs/rewrite/reference/screens in this repository.

import { mkdirSync } from "node:fs";
import { expect, test } from "@playwright/test";
import {
	installDesktopBridge,
	installDesktopBridgeOverrides,
} from "./bridge";

const OUT = "E:/Recordly-rewrite/docs/rewrite/reference/screens";
mkdirSync(OUT, { recursive: true });

const DESKTOP_BACKDROP = `
html {
	background:
		radial-gradient(1200px 700px at 18% 8%, #1b2740 0%, transparent 60%),
		radial-gradient(900px 600px at 85% 95%, #2a1b33 0%, transparent 55%),
		linear-gradient(135deg, #0a0d12 0%, #12161d 55%, #0a0d12 100%) !important;
}
`;

async function darkTheme(page: import("@playwright/test").Page) {
	await page.addInitScript(() => {
		try {
			localStorage.setItem("recordly.theme", "dark");
		} catch {
			// Storage can be unavailable before the document exists.
		}
	});
	await page.emulateMedia({ colorScheme: "dark" });
}

async function windowsBridge(
	page: import("@playwright/test").Page,
	platform: "win32" | "darwin" = "win32",
) {
	await installDesktopBridge(page);
	await installDesktopBridgeOverrides(
		page,
		({ targetPlatform }) => {
			const api = window.electronAPI;
			api.getPlatform = async () => targetPlatform;
			api.getWindowChrome = async () => ({ trafficLightsVisible: false });
			api.getMediaPermissionStatus = async () => ({
				success: true,
				microphone: "granted",
				camera: "granted",
			});
		},
		{ targetPlatform: platform },
	);
}

async function overlayBackdrop(page: import("@playwright/test").Page) {
	await page.addStyleTag({ content: DESKTOP_BACKDROP });
}

async function startRecordingState(page: import("@playwright/test").Page) {
	await page.evaluate(() => {
		const api = window.electronAPI as typeof window.electronAPI & {
			__captureRecordingListener?: (state: { recording: boolean; sourceName?: string }) => void;
		};
		const listener = api.__captureRecordingListener;
		listener?.({ recording: true, sourceName: "Built-in Display" });
	});
}

async function installRecordingListener(page: import("@playwright/test").Page) {
	await installDesktopBridgeOverrides(
		page,
		(args: { pausedAfterMs?: number }) => {
			const api = window.electronAPI as typeof window.electronAPI & {
				__captureRecordingListener?: (state: {
					recording: boolean;
					sourceName?: string;
				}) => void;
			};
			api.onRecordingStateChanged = (callback) => {
				api.__captureRecordingListener = callback;
				return () => {
					api.__captureRecordingListener = undefined;
				};
			};
			api.pauseNativeScreenRecording = async () => ({ success: true });
			api.resumeNativeScreenRecording = async () => ({ success: true });
			api.stopNativeScreenRecording = async () => ({
				success: true,
				path: "C:\\Recordings\\reference-capture.mp4",
			});
			api.startNativeScreenRecording = async () => ({ success: true });
			api.getSelectedSource = async () => ({
				id: "screen:1:0",
				name: "Built-in Display",
				thumbnail: "",
				display_id: "1",
			});
			void args;
		},
		{ pausedAfterMs: 0 },
	);
}

test.describe("reference screenshots", () => {
	test.describe.configure({ mode: "serial" });

	test("editor surfaces", async ({ page }) => {
		test.setTimeout(180000);
		await page.setViewportSize({ width: 1440, height: 1000 });
		await darkTheme(page);
		await windowsBridge(page);
		await installDesktopBridgeOverrides(page, () => {
			window.electronAPI.getCurrentUpdateToastPayload = async () => null;
		});
		await page.goto("/?windowType=editor");
		await expect(page.getByRole("navigation", { name: "Editor tools" })).toBeVisible({
			timeout: 30000,
		});
		await expect
			.poll(() =>
				page
					.locator("video")
					.evaluateAll((videos) =>
						videos.some((video) => (video as HTMLVideoElement).readyState >= 2),
					),
			)
			.toBe(true);
		await page.waitForTimeout(600);
		await page.screenshot({
			path: `${OUT}/editor-main.png`,
			fullPage: true,
			animations: "disabled",
		});

		await page.getByRole("button", { name: "Save to device", exact: true }).first().click();
		await expect(page.getByRole("grid", { name: "Format", exact: true })).toBeVisible();
		await page.waitForTimeout(600);
		await page.screenshot({ path: `${OUT}/editor-export.png`, animations: "disabled" });
		await page.keyboard.press("Escape");
		await expect(page.getByRole("grid", { name: "Format", exact: true })).toHaveCount(0);
		await page.waitForTimeout(400);

		await page.getByRole("button", { name: "Add", exact: true }).click();
		await page.getByRole("menuitem", { name: "Annotation", exact: true }).click();
		await expect(page.locator('[data-variant="annotation"] .timeline-block')).toBeVisible();
		await page.waitForTimeout(800);
		await page.screenshot({
			path: `${OUT}/editor-annotation.png`,
			fullPage: true,
			animations: "disabled",
		});

		await page.getByRole("button", { name: "Home", exact: true }).click();
		await expect(
			page.getByRole("dialog", { name: "Projects dashboard", exact: true }),
		).toBeVisible();
		await page.screenshot({ path: `${OUT}/editor-home.png`, animations: "disabled" });
		await page.keyboard.press("Escape");

		await page.getByRole("button", { name: "Settings", exact: true }).click();
		const settings = page.getByRole("dialog", { name: "Settings", exact: true });
		await expect(
			settings.getByRole("radiogroup", { name: "Appearance", exact: true }),
		).toBeVisible();
		await page.screenshot({ path: `${OUT}/editor-settings.png`, animations: "disabled" });
	});

	test("hud idle, recording and paused", async ({ page }) => {
		test.setTimeout(120000);
		await page.setViewportSize({ width: 1440, height: 900 });
		await darkTheme(page);
		await windowsBridge(page);
		await installRecordingListener(page);
		await page.goto("/?windowType=hud-overlay");
		await expect(page.getByRole("button", { name: "Record", exact: true })).toBeVisible({
			timeout: 20000,
		});
		await page.waitForTimeout(400);
		await overlayBackdrop(page);
		await page.screenshot({ path: `${OUT}/hud-idle.png`, animations: "disabled" });

		await startRecordingState(page);
		await expect(page.getByRole("button", { name: "Stop", exact: true })).toBeVisible();
		await page.waitForTimeout(2200);
		await page.screenshot({ path: `${OUT}/hud-recording.png`, animations: "disabled" });
	});

	test("hud microphone and camera popovers", async ({ page }) => {
		test.setTimeout(120000);
		await page.setViewportSize({ width: 1440, height: 900 });
		await darkTheme(page);
		await windowsBridge(page);
		await installDesktopBridgeOverrides(page, () => {
			const devices = [
				{
					deviceId: "default",
					kind: "audioinput",
					label: "Microphone Array (Realtek Audio)",
					groupId: "mic-1",
				},
				{
					deviceId: "mic-usb",
					kind: "audioinput",
					label: "USB Condenser Microphone",
					groupId: "mic-2",
				},
				{
					deviceId: "cam-hd",
					kind: "videoinput",
					label: "HD Pro Webcam C920",
					groupId: "cam-1",
				},
			] as MediaDeviceInfo[];
			Object.defineProperty(navigator.mediaDevices, "enumerateDevices", {
				configurable: true,
				value: async () => devices,
			});
		});
		await page.goto("/?windowType=hud-overlay");
		await expect(page.getByRole("button", { name: "Record", exact: true })).toBeVisible({
			timeout: 20000,
		});
		await overlayBackdrop(page);

		await page.getByRole("button", { name: "Audio settings", exact: true }).click();
		await page.waitForTimeout(400);
		await page.screenshot({ path: `${OUT}/hud-microphone.png`, animations: "disabled" });
		await page.keyboard.press("Escape");

		await page.getByRole("button", { name: "Camera settings", exact: true }).click();
		await page.waitForTimeout(400);
		await page.screenshot({ path: `${OUT}/hud-camera.png`, animations: "disabled" });
		await page.keyboard.press("Escape");

		await page.getByRole("button", { name: "Countdown delay", exact: true }).click();
		await page.waitForTimeout(400);
		await page.screenshot({ path: `${OUT}/hud-countdown.png`, animations: "disabled" });
	});

	test("source selector", async ({ page }) => {
		test.setTimeout(60000);
		await page.setViewportSize({ width: 620, height: 640 });
		await darkTheme(page);
		await windowsBridge(page);
		await installDesktopBridgeOverrides(page, () => {
			const thumb = (from: string, to: string, label: string) => {
				const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient></defs><rect width="320" height="180" fill="url(#g)"/><rect x="24" y="28" width="180" height="12" rx="6" fill="#ffffff" opacity=".55"/><rect x="24" y="52" width="120" height="10" rx="5" fill="#ffffff" opacity=".32"/><rect x="24" y="112" width="272" height="44" rx="10" fill="#000000" opacity=".22"/><text x="36" y="140" font-family="Segoe UI, sans-serif" font-size="16" fill="#ffffff" opacity=".78">${label}</text></svg>`;
				return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
			};
			window.electronAPI.getSources = async () => [
				{
					id: "screen:1:0",
					name: "Built-in Display",
					thumbnail: thumb("#1d4ed8", "#0f766e", "Built-in Display"),
					display_id: "1",
				},
				{
					id: "window:101:0",
					name: "Recordly Editor",
					thumbnail: thumb("#7c3aed", "#db2777", "Recordly Editor"),
					display_id: "1",
					appName: "Recordly",
				},
				{
					id: "window:102:0",
					name: "Launch checklist",
					thumbnail: thumb("#b45309", "#dc2626", "Launch checklist"),
					display_id: "1",
					appName: "Notes",
				},
			];
		});
		await page.goto("/?windowType=source-selector");
		await expect(page.getByRole("heading", { name: "Choose recording source", exact: true })).toBeVisible(
			{ timeout: 20000 },
		);
		await overlayBackdrop(page);
		await page.screenshot({ path: `${OUT}/source-selector.png`, animations: "disabled" });
	});

	test("countdown", async ({ page }) => {
		await page.setViewportSize({ width: 200, height: 200 });
		await darkTheme(page);
		await windowsBridge(page);
		await page.goto("/?windowType=countdown");
		await expect(page.getByText("3", { exact: true })).toBeVisible({ timeout: 20000 });
		await overlayBackdrop(page);
		await page.screenshot({ path: `${OUT}/countdown.png`, animations: "disabled" });
	});

	test("update toast phases", async ({ page }) => {
		test.setTimeout(120000);
		await page.setViewportSize({ width: 420, height: 236 });
		await darkTheme(page);
		await windowsBridge(page);
		await installDesktopBridgeOverrides(page, () => {
			window.electronAPI.getCurrentUpdateToastPayload = async () => ({
				version: "2.0.1",
				detail: "A new version of Recordly is available.",
				phase: "available",
				delayMs: 60000,
				isPreview: false,
			});
			const api = window.electronAPI as typeof window.electronAPI & {
				__captureUpdateToast?: (payload: unknown) => void;
			};
			api.onUpdateToastStateChanged = (callback) => {
				api.__captureUpdateToast = callback as (payload: unknown) => void;
				return () => {
					api.__captureUpdateToast = undefined;
				};
			};
		});
		await page.goto("/?windowType=update-toast");
		await expect(page.getByText("Update available", { exact: true })).toBeVisible({
			timeout: 20000,
		});
		await overlayBackdrop(page);
		await page.screenshot({ path: `${OUT}/update-available.png`, animations: "disabled" });

		const phases = [
			{
				file: "update-downloading.png",
				title: "Downloading your update",
				payload: {
					version: "2.0.1",
					detail: "Downloading the update.",
					phase: "downloading",
					delayMs: 0,
					progressPercent: 42,
					transferredBytes: 48 * 1024 * 1024,
					totalBytes: 112 * 1024 * 1024,
					bytesPerSecond: 9.4 * 1024 * 1024,
				},
			},
			{
				file: "update-ready.png",
				title: "Ready to restart",
				payload: {
					version: "2.0.1",
					detail: "Restart Recordly to finish the update.",
					phase: "ready",
					delayMs: 0,
					primaryAction: "install-and-restart",
				},
			},
			{
				file: "update-error.png",
				title: "Couldn't check for updates",
				payload: {
					version: "2.0.1",
					detail: "Could not reach the update server.",
					phase: "error",
					delayMs: 0,
					primaryAction: "retry-check",
				},
			},
		];
		for (const phase of phases) {
			await page.evaluate((payload) => {
				(window.electronAPI as unknown as { __captureUpdateToast?: (p: unknown) => void })
					.__captureUpdateToast?.(payload);
			}, phase.payload);
			await expect(page.getByText(phase.title, { exact: true })).toBeVisible();
			await page.waitForTimeout(200);
			await page.screenshot({ path: `${OUT}/${phase.file}`, animations: "disabled" });
		}
	});

	test("capture picker window, screen and area", async ({ page }) => {
		test.setTimeout(120000);
		await page.setViewportSize({ width: 1440, height: 900 });
		await darkTheme(page);
		await windowsBridge(page);
		const pickerWindows = [
			{
				id: "window:101:0",
				appName: "Notes",
				title: "Launch checklist",
				display_id: "1",
				x: 160,
				y: 140,
				width: 620,
				height: 460,
			},
			{
				id: "window:102:0",
				appName: "Safari",
				title: "Release notes",
				display_id: "1",
				x: 520,
				y: 220,
				width: 760,
				height: 560,
			},
		];
		await installDesktopBridgeOverrides(
			page,
			({ pickerWindows }) => {
				const api = window.electronAPI;
				Object.assign(api, {
					getCapturePickerContext: async () => ({
						displayBounds: { x: 0, y: 0, width: 1440, height: 900 },
						lastArea: null,
						allowArea: true,
						windows: pickerWindows,
						cursor: null,
					}),
					completeCapturePick: async () => undefined,
					capturePickerReady: () => {
						document.documentElement.dataset.pickerReady = "true";
					},
				});
			},
			{ pickerWindows },
		);
		await page.goto("/?windowType=capture-picker&displayId=1");
		await expect(page.locator("html")).toHaveAttribute("data-picker-ready", "true");
		await overlayBackdrop(page);

		await page.mouse.move(600, 300);
		await expect(page.getByText(/Launch checklist/)).toBeVisible();
		await page.screenshot({ path: `${OUT}/capture-picker-window.png`, animations: "disabled" });

		await page.mouse.move(1380, 60);
		await expect(page.getByText(/Entire screen/)).toBeVisible();
		await page.screenshot({ path: `${OUT}/capture-picker-screen.png`, animations: "disabled" });

		await page.mouse.move(300, 200);
		await page.mouse.down();
		await page.mouse.move(700, 450, { steps: 10 });
		await page.mouse.up();
		await expect(page.getByText(/Area/)).toBeVisible();
		await page.screenshot({ path: `${OUT}/capture-picker-area.png`, animations: "disabled" });
	});

	test("onboarding permissions", async ({ page }) => {
		test.setTimeout(60000);
		await page.setViewportSize({ width: 850, height: 850 });
		await darkTheme(page);
		await windowsBridge(page, "darwin");
		await installDesktopBridgeOverrides(page, () => {
			const api = window.electronAPI;
			api.getScreenRecordingPermissionStatus = async () => ({
				success: true,
				status: "denied",
			});
			api.getAccessibilityPermissionStatus = async () => ({
				success: true,
				trusted: false,
			});
			api.getMediaPermissionStatus = async () => ({
				success: true,
				microphone: "not-determined",
				camera: "denied",
			});
		});
		await page.goto("/?windowType=onboarding");
		await expect(page.locator("[data-recording-permissions]")).toBeVisible({ timeout: 20000 });
		await page.waitForTimeout(400);
		await page.screenshot({
			path: `${OUT}/onboarding-permissions.png`,
			animations: "disabled",
		});
	});

	test("onboarding intro logo reveal", async ({ page }) => {
		await page.setViewportSize({ width: 1440, height: 900 });
		await darkTheme(page);
		await windowsBridge(page);
		await page.goto("/?windowType=onboarding-intro");
		await page.waitForTimeout(650);
		await page.screenshot({ path: `${OUT}/onboarding-intro.png`, animations: "disabled" });
	});

	test("permission accessory", async ({ page }) => {
		await page.setViewportSize({ width: 420, height: 320 });
		await darkTheme(page);
		await windowsBridge(page);
		await page.goto("/?windowType=permission-accessory&permission=screen");
		await expect(page.getByText("Drag to System Settings", { exact: true })).toBeVisible({
			timeout: 20000,
		});
		await overlayBackdrop(page);
		await page.screenshot({
			path: `${OUT}/permission-accessory-screen.png`,
			animations: "disabled",
		});

		await page.goto("/?windowType=permission-accessory");
		await expect(page.getByText("Drag to System Settings", { exact: true })).toBeVisible();
		await overlayBackdrop(page);
		await page.screenshot({
			path: `${OUT}/permission-accessory-accessibility.png`,
			animations: "disabled",
		});
	});
});
