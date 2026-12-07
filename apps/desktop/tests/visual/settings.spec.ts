import { expect, test } from "@playwright/test";

test("appearance and motion settings apply and survive a reload", async ({ page }) => {
	await page.goto("/?windowType=editor");
	await page.getByRole("button", { name: "Settings" }).click();

	await page.getByRole("button", { name: "Light" }).click();
	await expect(page.locator("html")).toHaveClass(/light/);

	await page.getByText("Reduce motion").click();
	await expect(page.getByRole("checkbox", { name: "Reduce motion" })).toBeChecked();

	await page.reload();
	await expect(page.locator("html")).toHaveClass(/light/);
	await page.getByRole("button", { name: "Settings" }).click();
	await expect(page.getByRole("checkbox", { name: "Reduce motion" })).toBeChecked();
});
