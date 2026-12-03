import { expect, test } from "@playwright/test";

test("phase 1 shell renders with the reference tokens", async ({ page }) => {
	await page.goto("/");

	await expect(page.getByRole("heading", { name: /Your projects/ })).toBeVisible();
	await expect(page.getByText("Library", { exact: true })).toBeVisible();
	await expect(page.getByRole("heading", { name: "No projects yet" })).toBeVisible();

	const body = page.locator("body");
	await expect(body).toHaveCSS("font-family", /DM Sans/);
	await expect(body).toHaveCSS("background-color", "oklch(0.12 0.005 285.823)");

	await expect(page).toHaveScreenshot("shell.png", {
		animations: "disabled",
		fullPage: false,
	});
});

test("window type query selects every surface", async ({ page }) => {
	await page.goto("/?windowType=hud-overlay");
	await expect(page.getByRole("button", { name: "Start recording" })).toBeVisible();

	await page.goto("/?windowType=source-selector");
	await expect(page.getByRole("heading", { name: "Choose recording source" })).toBeVisible();

	await page.goto("/?windowType=countdown&seconds=3");
	await expect(page.getByRole("status")).toBeVisible();

	await page.goto("/?windowType=update-toast");
	await expect(page.getByRole("heading", { name: "Update available" })).toBeVisible();

	await page.goto("/?windowType=capture-picker");
	await expect(page.getByText(/Entire screen/)).toBeVisible();

	await page.goto("/?windowType=onboarding");
	await expect(page.getByRole("heading", { name: /Allow Recordly to record/ })).toBeVisible();

	await page.goto("/?windowType=onboarding-intro");
	await expect(page.locator(".onboarding-intro")).toBeVisible();

	await page.goto("/?windowType=permission-accessory&permission=screen");
	await expect(page.getByRole("heading", { name: "Drag to System Settings" })).toBeVisible();
});

test("auxiliary surfaces keep the reference geometry", async ({ page }) => {
	const shots = [
		{ name: "hud-overlay", type: "hud-overlay", width: 1440, height: 900 },
		{ name: "source-selector", type: "source-selector", width: 620, height: 640 },
		{ name: "countdown", type: "countdown&seconds=3", width: 200, height: 200 },
		{ name: "update-toast", type: "update-toast", width: 420, height: 236 },
		{ name: "capture-picker", type: "capture-picker", width: 1440, height: 900 },
		{ name: "onboarding", type: "onboarding", width: 850, height: 850 },
		{ name: "permission-accessory", type: "permission-accessory&permission=screen", width: 368, height: 264 },
	];

	for (const shot of shots) {
		await page.setViewportSize({ width: shot.width, height: shot.height });
		await page.goto(`/?windowType=${shot.type}`);
		await page.waitForTimeout(250);
		await expect(page).toHaveScreenshot(`${shot.name}.png`, {
			animations: "disabled",
			fullPage: false,
		});
	}
});
