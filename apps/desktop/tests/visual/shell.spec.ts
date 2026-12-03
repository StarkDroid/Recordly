import { expect, test } from "@playwright/test";

test("phase 0 shell renders with the reference tokens", async ({ page }) => {
	await page.goto("/");

	await expect(page.getByRole("heading", { name: "Recordly, rebuilt on Tauri." })).toBeVisible();
	await expect(page.getByText("Phase 0 · Foundation")).toBeVisible();
	await expect(page.getByText("Tauri 2", { exact: true })).toBeVisible();

	const body = page.locator("body");
	await expect(body).toHaveCSS("font-family", /DM Sans/);
	await expect(body).toHaveCSS("background-color", "oklch(0.12 0.005 285.823)");

	await expect(page).toHaveScreenshot("shell.png", {
		animations: "disabled",
		fullPage: false,
	});
});

test("window type query selects the surface", async ({ page }) => {
	await page.goto("/?windowType=hud-overlay");
	await expect(page.locator("header").getByText(/hud-overlay/i)).toBeVisible();

	await page.goto("/?windowType=onboarding");
	await expect(page.locator("header").getByText(/onboarding/i)).toBeVisible();
});
