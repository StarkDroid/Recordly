import { expect, test } from "@playwright/test";

const SURFACES = [
	"editor",
	"hud-overlay",
	"source-selector",
	"countdown",
	"update-toast",
	"capture-picker",
	"onboarding",
	"onboarding-intro",
	"permission-accessory",
];

for (const surface of SURFACES) {
	test(`${surface} exposes accessible names`, async ({ page }) => {
		await page.goto(`/?windowType=${surface}`);
		await page.waitForTimeout(200);

		const unnamedButtons = await page.locator("button").evaluateAll((nodes) =>
			nodes
				.filter((node) => {
					const label = node.getAttribute("aria-label")?.trim();
					const title = node.getAttribute("title")?.trim();
					const text = node.textContent?.trim();
					return !label && !title && !text;
				})
				.map((node) => node.outerHTML.slice(0, 140)),
		);
		expect(unnamedButtons, "buttons without an accessible name").toEqual([]);

		const unlabeledFields = await page
			.locator("input:not([type=hidden]), select, textarea")
			.evaluateAll((nodes) =>
				nodes
					.filter((node) => {
						if (node.getAttribute("aria-label")?.trim()) return false;
						if (node.getAttribute("aria-labelledby")?.trim()) return false;
						return !node.closest("label");
					})
					.map((node) => node.outerHTML.slice(0, 140)),
			);
		expect(unlabeledFields, "form fields without a label").toEqual([]);
	});
}

test("settings dialog closes with Escape and returns focus", async ({ page }) => {
	await page.goto("/?windowType=editor");
	const trigger = page.getByRole("button", { name: "Settings" });
	await trigger.click();
	await expect(page.getByRole("dialog", { name: "Settings" })).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(page.getByRole("dialog", { name: "Settings" })).toHaveCount(0);
	await expect(trigger).toBeFocused();
});
