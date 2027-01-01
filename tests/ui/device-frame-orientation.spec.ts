import { expect, test } from "@playwright/test";
import { installDesktopBridge, installDesktopBridgeOverrides } from "./bridge";

test("device frame orientation follows the frame by default and can be overridden", async ({
	page,
}) => {
	await installDesktopBridge(page, "filmstrip.mp4");
	await installDesktopBridgeOverrides(page, () => {
		window.electronAPI.getAppSetting = (name) =>
			JSON.parse(localStorage.getItem(name) ?? "null");
		window.electronAPI.setAppSetting = (name, value) => {
			localStorage.setItem(name, JSON.stringify(value));
			return true;
		};
		window.electronAPI.getCurrentRecordingSession = async () => ({
			success: true,
			session: {
				videoPath: `${location.origin}/tests/ui/fixtures/filmstrip.mp4`,
				captureSourceKind: "screen",
			},
		});
		window.electronAPI.loadCurrentProjectFile = async () => ({ success: false });
	});
	await page.goto("/?windowType=editor");
	const blackFrame = page.getByRole("button", { name: "Black iPhone frame", exact: true });
	await expect(blackFrame).toBeVisible({ timeout: 30000 });
	await expect(page.getByRole("radio", { name: "Orientation" })).toHaveCount(0);

	await blackFrame.click();
	await expect(blackFrame).toHaveAttribute("aria-pressed", "true");
	const auto = page.getByRole("radio", { name: "Auto", exact: true });
	const portrait = page.getByRole("radio", { name: "Portrait", exact: true });
	const landscape = page.getByRole("radio", { name: "Landscape", exact: true });
	await expect(auto).toBeChecked();

	await landscape.click();
	await expect(landscape).toBeChecked();
	await expect
		.poll(() =>
			page.evaluate(
				() =>
					JSON.parse(localStorage.getItem("recordly.editor.preferences.v2") ?? "{}")
						.deviceFrameOrientation,
			),
		)
		.toBe("landscape");

	await portrait.click();
	await expect(portrait).toBeChecked();
	await auto.click();
	await expect(auto).toBeChecked();
});
