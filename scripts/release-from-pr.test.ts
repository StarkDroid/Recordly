import { describe, expect, it } from "vitest";
import { buildChangelogEntry, classifyBump, highestBump, nextVersion } from "./release-from-pr.mjs";

const pr = (overrides = {}) => ({
	number: 1,
	title: "feat: add a feature",
	body: "",
	labels: [],
	url: "https://github.com/StarkDroid/Recordly/pull/1",
	author: { login: "StarkDroid" },
	...overrides,
});

describe("nextVersion", () => {
	it("bumps major, minor and patch", () => {
		expect(nextVersion("2.0.0", "major")).toBe("3.0.0");
		expect(nextVersion("2.0.0", "minor")).toBe("2.1.0");
		expect(nextVersion("2.0.0", "patch")).toBe("2.0.1");
	});

	it("finalizes a prerelease with a patch bump", () => {
		expect(nextVersion("2.0.0-beta.3", "patch")).toBe("2.0.0");
	});
});

describe("classifyBump", () => {
	it("prefers explicit release labels", () => {
		expect(classifyBump(pr({ labels: [{ name: "release:major" }] }))).toBe("major");
		expect(classifyBump(pr({ labels: [{ name: "release:minor" }] }))).toBe("minor");
		expect(classifyBump(pr({ labels: [{ name: "release:patch" }] }))).toBe("patch");
		expect(classifyBump(pr({ labels: [{ name: "breaking change" }] }))).toBe("major");
	});

	it("infers from conventional titles and breaking notes", () => {
		expect(classifyBump(pr({ title: "feat!: drop support" }))).toBe("major");
		expect(classifyBump(pr({ title: "fix: bug", body: "BREAKING CHANGE: removed" }))).toBe(
			"major",
		);
		expect(classifyBump(pr({ title: "feat: new thing" }))).toBe("minor");
		expect(classifyBump(pr({ title: "fix: bug" }))).toBe("patch");
		expect(classifyBump(pr({ title: "Patch dependency advisories" }))).toBe("patch");
	});
});

describe("highestBump", () => {
	it("takes the highest bump across the released PRs", () => {
		expect(
			highestBump([
				pr({ title: "refactor: tidy" }),
				pr({ title: "feat: zoom" }),
				pr({ title: "fix: crash" }),
			]),
		).toBe("minor");
		expect(
			highestBump([
				pr({ title: "feat: zoom" }),
				pr({ labels: [{ name: "release:major" }], title: "change api" }),
			]),
		).toBe("major");
		expect(highestBump([pr({ title: "fix: crash" }), pr({ title: "docs: readme" })])).toBe(
			"patch",
		);
	});
});

describe("buildChangelogEntry", () => {
	it("groups PRs by category and demotes description headings", () => {
		const entry = buildChangelogEntry({
			version: "2.1.0",
			date: "2026-12-25",
			prs: [
				pr({
					number: 4,
					title: "feat: caret-following typing zooms",
					url: "https://github.com/StarkDroid/Recordly/pull/4",
					body: "## Summary\r\n\r\n\r\n- zooms follow the caret",
				}),
				pr({
					number: 3,
					title: "refactor: share the device list",
					url: "https://github.com/StarkDroid/Recordly/pull/3",
				}),
				pr({
					number: 5,
					title: "Patch dependency advisories",
					url: "https://github.com/StarkDroid/Recordly/pull/5",
				}),
			],
		});

		expect(entry).toContain("## v2.1.0 - 2026-12-25");
		expect(entry).toContain("### Features");
		expect(entry).toContain("### Refactoring");
		expect(entry).toContain("### Changes");
		expect(entry).toContain(
			"#### Caret-following typing zooms ([#4](https://github.com/StarkDroid/Recordly/pull/4)) by @StarkDroid",
		);
		expect(entry).toContain("##### Summary\n\n- zooms follow the caret");
		expect(entry.indexOf("### Features")).toBeLessThan(entry.indexOf("### Refactoring"));
		expect(entry.indexOf("### Refactoring")).toBeLessThan(entry.indexOf("### Changes"));
		expect(entry).not.toContain("\n\n\n");
	});
});
