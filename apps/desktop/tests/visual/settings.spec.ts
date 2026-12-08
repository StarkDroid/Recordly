import { expect, test } from "@playwright/test";

test("folders are created and survive a reload", async ({ page }) => {
	await page.goto("/?windowType=editor");
	await page.getByTitle("New folder").click();
	await page.getByLabel("Folder name").fill("Reference folder");
	await page.getByRole("button", { name: "Create folder" }).click();
	await expect(page.getByText("Reference folder").first()).toBeVisible();
	await page.reload();
	await expect(page.getByText("Reference folder").first()).toBeVisible();
});

test("webcam shape controls persist from the HUD", async ({ page }) => {
	await page.goto("/?windowType=hud-overlay");
	await page.getByRole("button", { name: "Camera settings" }).click();
	await page.getByRole("button", { name: "Circle" }).click();
	await expect(page.getByRole("button", { name: "Circle" })).toHaveClass(/active/);
	await page.reload();
	await page.getByRole("button", { name: "Camera settings" }).click();
	await expect(page.getByRole("button", { name: "Circle" })).toHaveClass(/active/);
});

test("appearance and motion settings apply and survive a reload", async ({ page }) => {
	await page.goto("/?windowType=editor");
	await page.getByRole("button", { name: "Settings" }).click();

	await page.getByRole("button", { name: "Light" }).click();
	await expect(page.locator("html")).toHaveClass(/light/);

	await page.getByRole("button", { name: "Motion", exact: true }).click();
	await page.getByText("Reduce motion", { exact: true }).click();
	await expect(page.getByRole("checkbox", { name: "Reduce motion" })).toBeChecked();

	await page.reload();
	await expect(page.locator("html")).toHaveClass(/light/);
	await page.getByRole("button", { name: "Settings" }).click();
	await page.getByRole("button", { name: "Motion", exact: true }).click();
	await expect(page.getByRole("checkbox", { name: "Reduce motion" })).toBeChecked();
});
