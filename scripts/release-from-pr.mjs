#!/usr/bin/env node
/**
 * Turns one or more merged pull requests into a release.
 *
 * - By default, collects every merged PR on the current branch that is not
 *   covered by an earlier release tag (excluding PRs labeled `skip-release`).
 * - Reads PR titles, descriptions and labels with `gh`.
 * - Chooses the semver bump: the highest bump across the released PRs wins.
 *   Labels `release:major/minor/patch` win per PR, then conventional-commit
 *   prefixes (`feat!:` / `BREAKING CHANGE` => major, `feat:` => minor),
 *   everything else is a patch.
 * - Bumps package.json (the app reads its version from there), prepends a
 *   grouped changelog entry to CHANGELOG.md, commits, tags vX.Y.Z, pushes and
 *   creates the GitHub release with the PRs as its notes.
 *
 * Usage:
 *   npm run release -- [--pr <number> | --all] [--bump patch|minor|major]
 *                      [--repo owner/name] [--dry-run] [--draft] [--no-push]
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const ROOT = process.cwd();
const PR_FIELDS = "number,title,body,labels,url,author,mergedAt,baseRefName";
const CHANGELOG_HEADER =
	"# Changelog\n\nEvery release collects the merged pull requests not covered by an earlier release tag, with entries grouped from their titles and descriptions.\n\n";
const CATEGORY_BY_TYPE = {
	feat: "Features",
	fix: "Fixes",
	perf: "Performance",
	refactor: "Refactoring",
	docs: "Documentation",
	test: "Tests",
	tests: "Tests",
	build: "Build",
	ci: "Build",
	chore: "Maintenance",
	style: "Maintenance",
	revert: "Fixes",
};
const CATEGORY_ORDER = [
	"Features",
	"Fixes",
	"Performance",
	"Refactoring",
	"Build",
	"Maintenance",
	"Documentation",
	"Tests",
	"Changes",
];
const BUMP_LEVEL = { patch: 0, minor: 1, major: 2 };

function usage() {
	console.error(`Usage: node scripts/release-from-pr.mjs [options]

  Releases every merged pull request on the current branch that is not yet
  covered by a release tag. Pass --pr to release one specific merged PR.

  --pr <number>        Release one merged PR instead of all pending PRs
  --all                Release every unreleased merged PR (default)
  --bump <kind>        Force patch, minor or major (default: highest PR bump)
  --repo <owner/name>  GitHub repository (default: the fork remote)
  --dry-run            Print the version and changelog entry, change nothing
  --draft              Create a draft GitHub release
  --no-push            Commit and tag locally without pushing or publishing
  --help               Show this help`);
}

function parseArgs(argv) {
	const args = {
		pr: null,
		all: false,
		bump: null,
		repo: null,
		dryRun: false,
		draft: false,
		push: true,
	};
	for (let index = 0; index < argv.length; index += 1) {
		const arg = argv[index];
		if (arg === "--pr") args.pr = Number(argv[++index]);
		else if (arg === "--all") args.all = true;
		else if (arg === "--bump") args.bump = argv[++index];
		else if (arg === "--repo") args.repo = argv[++index];
		else if (arg === "--dry-run") args.dryRun = true;
		else if (arg === "--draft") args.draft = true;
		else if (arg === "--no-push") args.push = false;
		else if (arg === "--help" || arg === "-h") {
			usage();
			process.exit(0);
		} else throw new Error(`Unknown argument: ${arg}`);
	}
	if (args.pr !== null && (!Number.isInteger(args.pr) || args.pr <= 0))
		throw new Error("--pr must be a positive pull request number");
	if (args.pr && args.all) throw new Error("Use either --pr or --all, not both");
	if (args.bump && !["patch", "minor", "major"].includes(args.bump))
		throw new Error("--bump must be patch, minor or major");
	return args;
}

function run(command, args, options = {}) {
	const output = execFileSync(command, args, {
		cwd: ROOT,
		encoding: "utf8",
		stdio: options.stdio ?? ["ignore", "pipe", "pipe"],
	});
	return typeof output === "string" ? output.trim() : "";
}

function succeeds(command, args) {
	try {
		run(command, args);
		return true;
	} catch {
		return false;
	}
}

function ghJson(args) {
	return JSON.parse(run("gh", args));
}

export function parseVersion(version) {
	const match = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/.exec(version);
	if (!match) throw new Error(`Unsupported version: ${version}`);
	return {
		major: Number(match[1]),
		minor: Number(match[2]),
		patch: Number(match[3]),
		prerelease: match[4] ?? null,
	};
}

export function nextVersion(version, bump) {
	const { major, minor, patch, prerelease } = parseVersion(version);
	if (bump === "major") return `${major + 1}.0.0`;
	if (bump === "minor") return `${major}.${minor + 1}.0`;
	// A patch after a prerelease finalizes that prerelease instead of skipping it.
	if (prerelease) return `${major}.${minor}.${patch}`;
	return `${major}.${minor}.${patch + 1}`;
}

function labelNames(pr) {
	return (pr.labels ?? []).map((label) =>
		(typeof label === "string" ? label : (label.name ?? "")).toLowerCase().trim(),
	);
}

export function classifyBump(pr) {
	const labels = labelNames(pr);
	for (const label of labels) {
		const match = /^(?:release[:/ ]?)?(major|minor|patch)$/.exec(label);
		if (match) return match[1];
	}
	if (labels.some((label) => label.includes("breaking"))) return "major";

	const title = (pr.title ?? "").trim();
	const breakingBody = /\bbreaking[ -]change\b/i.test(pr.body ?? "");
	const conventional = /^([a-z]+)(?:\([^)]*\))?(!)?:/i.exec(title);
	if (conventional) {
		if (conventional[2] || breakingBody) return "major";
		if (conventional[1].toLowerCase() === "feat") return "minor";
		return "patch";
	}
	if (breakingBody) return "major";
	if (/^feat\b/i.test(title)) return "minor";
	return "patch";
}

export function highestBump(prs) {
	let highest = "patch";
	for (const pr of prs) {
		const bump = classifyBump(pr);
		if (BUMP_LEVEL[bump] > BUMP_LEVEL[highest]) highest = bump;
	}
	return highest;
}

function cleanBody(body) {
	return (body ?? "")
		.replace(/<!--[\s\S]*?-->/g, "")
		.replace(/\r\n/g, "\n")
		.replace(/\n{3,}/g, "\n\n")
		.trim();
}

function parseConventionalTitle(title) {
	const trimmed = (title ?? "").trim();
	const match = /^([a-z]+)(?:\(([^)]*)\))?!?:\s*(.+)$/i.exec(trimmed);
	if (!match) return { type: null, scope: null, subject: trimmed };
	return { type: match[1].toLowerCase(), scope: match[2] ?? null, subject: match[3] };
}

function categoryFor(pr) {
	const { type } = parseConventionalTitle(pr.title);
	return CATEGORY_BY_TYPE[type] ?? "Changes";
}

function demoteHeadings(text, levels) {
	let inFence = false;
	return text
		.split("\n")
		.map((line) => {
			if (/^\s*(```|~~~)/.test(line)) {
				inFence = !inFence;
				return line;
			}
			if (inFence) return line;
			return line.replace(/^(\s{0,3})(#{1,6})[ \t]+/, (_match, space, hashes) => {
				const depth = Math.min(6, hashes.length + levels);
				return `${space}${"#".repeat(depth)} `;
			});
		})
		.join("\n");
}

function formatPrHeading(pr) {
	const { scope, subject } = parseConventionalTitle(pr.title);
	const title = subject
		? `${subject.charAt(0).toUpperCase()}${subject.slice(1)}`
		: `PR #${pr.number}`;
	const scopeSuffix = scope ? ` (${scope})` : "";
	const author = pr.author?.login ?? "unknown";
	return `#### ${title}${scopeSuffix} ([#${pr.number}](${pr.url})) by @${author}`;
}

function buildGroupedBody(prs) {
	const grouped = new Map();
	for (const pr of prs) {
		const category = categoryFor(pr);
		if (!grouped.has(category)) grouped.set(category, []);
		grouped.get(category).push(pr);
	}
	const categories = [
		...CATEGORY_ORDER.filter((category) => grouped.has(category)),
		...[...grouped.keys()].filter((category) => !CATEGORY_ORDER.includes(category)),
	];
	return categories
		.map((category) => {
			const entries = grouped.get(category).map((pr) => {
				const body = cleanBody(pr.body);
				return [formatPrHeading(pr), ...(body ? ["", demoteHeadings(body, 3)] : [])].join(
					"\n",
				);
			});
			return `### ${category}\n\n${entries.join("\n\n")}`;
		})
		.join("\n\n");
}

function normalizePrs({ pr, prs }) {
	return prs ?? (pr ? [pr] : []);
}

export function buildChangelogEntry({ version, pr, prs, date }) {
	const items = normalizePrs({ pr, prs });
	return [`## v${version} - ${date}`, "", buildGroupedBody(items), "", ""].join("\n");
}

function buildReleaseNotes({ version, prs }) {
	const links = prs.map((pr) => `[#${pr.number}](${pr.url})`).join(", ");
	return `${buildGroupedBody(prs)}

---

**Version:** v${version}
**Pull requests:** ${links}
`;
}

function repoFromRemote() {
	const remote = succeeds("git", ["remote", "get-url", "fork"]) ? "fork" : "origin";
	const url = run("git", ["remote", "get-url", remote]);
	const match = /github\.com[:/]([^/]+)\/([^/.]+?)(?:\.git)?$/.exec(url);
	if (!match) throw new Error(`Cannot read a GitHub repository from ${remote}: ${url}`);
	return { repo: `${match[1]}/${match[2]}`, remote };
}

function latestReleaseTag() {
	const listed = run("git", ["tag", "--merged", "HEAD", "--list", "v*", "--sort=-v:refname"]);
	if (!listed) return null;
	for (const tag of listed.split(/\r?\n/).filter(Boolean)) {
		try {
			parseVersion(tag.replace(/^v/, ""));
			return tag;
		} catch {
			// Ignore non-release tags such as upstream tooling tags.
		}
	}
	return null;
}

function resolvePr({ pr, repo }) {
	return ghJson(["pr", "view", String(pr), "--repo", repo, "--json", PR_FIELDS]);
}

function resolveUnreleasedPrs({ repo, branch }) {
	const merged = ghJson([
		"pr",
		"list",
		"--repo",
		repo,
		"--state",
		"merged",
		"--base",
		branch,
		"--limit",
		"100",
		"--json",
		`${PR_FIELDS},mergeCommit`,
	]);
	const tag = latestReleaseTag();
	const pending = merged.filter((entry) => {
		if (labelNames(entry).includes("skip-release")) return false;
		const oid = entry.mergeCommit?.oid;
		if (tag && oid && succeeds("git", ["merge-base", "--is-ancestor", oid, tag])) return false;
		return true;
	});
	for (const entry of pending) {
		const oid = entry.mergeCommit?.oid;
		if (!oid)
			throw new Error(
				`PR #${entry.number} has no merge commit; pass --pr ${entry.number} to release it explicitly.`,
			);
		if (!succeeds("git", ["merge-base", "--is-ancestor", oid, "HEAD"]))
			throw new Error(
				`PR #${entry.number} is merged on ${branch} but not in HEAD. Pull the latest ${branch} and retry.`,
			);
	}
	return pending.sort((left, right) =>
		String(left.mergedAt ?? "").localeCompare(String(right.mergedAt ?? "")),
	);
}

function releaseDate() {
	const now = new Date();
	const month = String(now.getMonth() + 1).padStart(2, "0");
	const day = String(now.getDate()).padStart(2, "0");
	return `${now.getFullYear()}-${month}-${day}`;
}

function writeGithubOutput(values) {
	const outputFile = process.env.GITHUB_OUTPUT;
	if (!outputFile) return;
	const lines = Object.entries(values).map(([key, value]) => `${key}=${value}`);
	fs.appendFileSync(outputFile, `${lines.join("\n")}\n`, "utf8");
}

function updateManifests(version) {
	const packageFile = path.join(ROOT, "package.json");
	const manifest = JSON.parse(fs.readFileSync(packageFile, "utf8"));
	manifest.version = version;
	fs.writeFileSync(packageFile, `${JSON.stringify(manifest, null, "\t")}\n`, "utf8");

	const lockFile = path.join(ROOT, "package-lock.json");
	if (!fs.existsSync(lockFile)) return;
	const lock = JSON.parse(fs.readFileSync(lockFile, "utf8"));
	lock.version = version;
	if (lock.packages?.[""]) lock.packages[""].version = version;
	fs.writeFileSync(lockFile, `${JSON.stringify(lock, null, "\t")}\n`, "utf8");
}

function updateChangelog(entry) {
	const file = path.join(ROOT, "CHANGELOG.md");
	const existing = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
	const firstHeading = existing.indexOf("\n## ");
	const body = firstHeading === -1 ? existing.trim() : existing.slice(firstHeading + 1).trim();
	fs.writeFileSync(file, `${CHANGELOG_HEADER}${entry}${body ? `${body}\n` : ""}`, "utf8");
}

async function main() {
	const args = parseArgs(process.argv.slice(2));
	const branch = run("git", ["rev-parse", "--abbrev-ref", "HEAD"]);
	if (branch === "HEAD") throw new Error("Check out a branch before releasing.");
	if (!args.dryRun && run("git", ["status", "--porcelain"]))
		throw new Error("Commit or stash your changes before releasing.");

	const { repo: detectedRepo, remote } = repoFromRemote();
	const repo = args.repo ?? detectedRepo;
	let prs;
	if (args.pr) {
		const pr = resolvePr({ pr: args.pr, repo });
		if (!pr.mergedAt) throw new Error(`PR #${pr.number} is not merged yet.`);
		prs = [pr];
	} else {
		prs = resolveUnreleasedPrs({ repo, branch });
		if (prs.length === 0) {
			writeGithubOutput({ released: "false", tag: "" });
			console.log(`No unreleased merged pull requests on ${branch}.`);
			return;
		}
	}
	const bump = args.bump ?? highestBump(prs);
	const version = nextVersion(
		JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8")).version,
		bump,
	);
	const tag = `v${version}`;
	if (succeeds("git", ["rev-parse", "-q", "--verify", `refs/tags/${tag}`]))
		throw new Error(`${tag} already exists.`);

	const date = releaseDate();
	const entry = buildChangelogEntry({ version, prs, date });
	const notes = buildReleaseNotes({ version, prs });

	console.log(`Releasing ${prs.length} pull request${prs.length === 1 ? "" : "s"}:`);
	for (const pr of prs) console.log(`- #${pr.number} ${pr.title}`);
	console.log(`Bump: ${bump} -> ${tag}\n`);
	console.log(entry);

	if (args.dryRun) return;

	updateManifests(version);
	updateChangelog(entry);
	run("git", ["add", "package.json", "package-lock.json", "CHANGELOG.md"]);
	const commitBody = prs.map((pr) => `- ${pr.title} (#${pr.number})`).join("\n");
	run("git", ["commit", "-m", `chore(release): ${tag}`, "-m", commitBody]);
	run("git", ["tag", "-a", tag, "-m", `Release ${tag}`]);

	if (args.push) {
		run("git", ["push", remote, branch, tag], { stdio: "inherit" });
		const notesFile = path.join(os.tmpdir(), `recordly-release-${version}.md`);
		fs.writeFileSync(notesFile, notes, "utf8");
		run(
			"gh",
			[
				"release",
				"create",
				tag,
				"--repo",
				repo,
				"--title",
				tag,
				"--notes-file",
				notesFile,
				"--verify-tag",
				...(args.draft ? ["--draft"] : []),
			],
			{ stdio: "inherit" },
		);
	}
	writeGithubOutput({ released: "true", tag });
	console.log(`\nReleased ${tag} on ${repo}.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	main().catch((error) => {
		console.error(error instanceof Error ? error.message : error);
		process.exit(1);
	});
}
