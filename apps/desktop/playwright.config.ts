import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
	testDir: "./tests/visual",
	fullyParallel: true,
	forbidOnly: Boolean(process.env.CI),
	retries: process.env.CI ? 2 : 0,
	reporter: process.env.CI ? "github" : "list",
	use: {
		baseURL: "http://127.0.0.1:1420",
		trace: "on-first-retry",
	},
	expect: {
		toHaveScreenshot: {
			animations: "disabled",
			maxDiffPixelRatio: 0.01,
		},
	},
	projects: [
		{
			name: "chromium",
			use: {
				...devices["Desktop Chrome"],
				viewport: { width: 1280, height: 800 },
				deviceScaleFactor: 1,
			},
		},
	],
	webServer: {
		command: "npm run dev -- --port 1420",
		url: "http://127.0.0.1:1420",
		reuseExistingServer: !process.env.CI,
		timeout: 120_000,
	},
});
