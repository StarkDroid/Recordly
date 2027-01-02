import { expect, test } from "@playwright/test";
import { installDesktopBridge, installDesktopBridgeOverrides } from "./bridge";
import { openHud } from "./hud";

test("the recording HUD camera picker omits webcam width while keeping the editor setting", async ({
	page,
}) => {
	await installDesktopBridge(page);
	await installDesktopBridgeOverrides(page, () => {
		window.electronAPI.getEditorMode = async () => false;
		window.electronAPI.getMediaPermissionStatus = async () => ({
			success: true,
			screen: "granted",
			microphone: "granted",
			camera: "granted",
		});
		window.electronAPI.getRecordingPreferences = async () => ({
			success: true,
			microphoneEnabled: false,
			systemAudioEnabled: true,
			webcamEnabled: false,
		});
		navigator.mediaDevices.enumerateDevices = async () =>
			[
				{
					kind: "videoinput",
					deviceId: "desk-camera",
					label: "Desk camera",
					groupId: "camera",
				},
			] as MediaDeviceInfo[];
		navigator.mediaDevices.getUserMedia = async () => {
			const canvas = document.createElement("canvas");
			canvas.width = 160;
			canvas.height = 90;
			return canvas.captureStream(30);
		};
	});
	await openHud(page);
	await page.getByRole("button", { name: "Camera settings", exact: true }).click();
	const dialog = page.getByRole("dialog", { name: "Camera settings", exact: true });
	await expect(dialog).toBeVisible();
	await dialog.getByRole("button", { name: "Desk camera", exact: true }).click();
	await expect(dialog.getByRole("slider", { name: "Webcam Roundness", exact: true })).toBeVisible();
	await expect(dialog.getByRole("slider", { name: "Webcam size", exact: true })).toHaveCount(0);
	await expect(dialog.getByRole("slider", { name: "Webcam Width", exact: true })).toHaveCount(0);
});
