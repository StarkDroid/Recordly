import { expect, test } from "@playwright/test";
import { installDesktopBridge, installDesktopBridgeOverrides } from "./bridge";

test("shows the playback quality control and lets the editor set its resolution", async ({
	page,
}) => {
	await installDesktopBridge(page);
	await page.goto("/?windowType=editor");
	const quality = page.getByRole("button", { name: /^Playback resolution:/ });
	await expect(quality).toBeEnabled({ timeout: 30000 });
	await expect(quality).toHaveAccessibleName("Playback resolution: Auto");

	await quality.click();
	const dialog = page.getByRole("dialog", { name: "Playback resolution" });
	await expect(dialog).toBeVisible();
	await dialog.getByRole("radio", { name: "1/2", exact: true }).press("Space");
	await expect(quality).toHaveAccessibleName("Playback resolution: 1/2");
	await expect(quality).toContainText("Quality: 1/2");

	await quality.click();
	await dialog.getByRole("radio", { name: "1/4", exact: true }).press("Space");
	await expect(quality).toHaveAccessibleName("Playback resolution: 1/4");

	await quality.click();
	await dialog.getByRole("radio", { name: "Full", exact: true }).press("Space");
	await expect(quality).toHaveAccessibleName("Playback resolution: Full");

	await quality.click();
	await dialog.getByRole("radio", { name: "Auto", exact: true }).press("Space");
	await expect(quality).toHaveAccessibleName("Playback resolution: Auto");
});

test("keeps the preview proxy quality menu available alongside Crop", async ({ page }) => {
	await installDesktopBridge(page);
	await installDesktopBridgeOverrides(page, () => {
		window.electronAPI.openPreviewProxy = async () => {
			throw new Error("not previewing");
		};
		window.electronAPI.writePreviewProxy = async () => {
			throw new Error("not previewing");
		};
		window.electronAPI.finishPreviewProxy = async () => {
			throw new Error("not previewing");
		};
	});
	await page.goto("/?windowType=editor");
	const proxy = page.getByRole("button", { name: "Proxy", exact: true });
	await expect(proxy).toBeVisible({ timeout: 30000 });
	await expect(page.getByRole("button", { name: "Crop", exact: true })).toBeVisible();
});
