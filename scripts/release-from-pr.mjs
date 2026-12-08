#!/usr/bin/env node
/**
 * Turns a merged pull request into a release.
 *
 * - Reads the PR title, description and labels with `gh`.
 * - Chooses the semver bump: release:major/minor/patch labels win, then
 *   conventional-commit prefixes (`feat!:` / `BREAKING CHANGE` => major,
 *   `feat:` => minor), everything else is a patch.
 * - Bumps package.json (the app reads its version from there), prepends the
 *   PR description to CHANGELOG.md, commits, tags vX.Y.Z, pushes and creates
 *   the GitHub release with the PR description as its notes.
 *
 * Usage:
 *   npm run release -- [--pr <number>] [--bump patch|minor|major]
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
	"# Changelog\n\nEvery merged pull request becomes a release and the pull request description is the release note.\n\n";

function usage() {
	console.error(`Usage: node scripts/release-from-pr.mjs [options]

  --pr <number>        Merged PR to release (default: latest merged PR in HEAD)
  --bump <kind>        Force patch, minor or major (default: inferred from the PR)
  --repo <owner/name>  GitHub repository (default: the fork remote)
  --dry-run            Print the version and changelog entry, change nothing
  --draft              Create a draft GitHub release
  --no-push            Commit and tag locally without pushing or publishing
  --help               Show this help`);
}

function parseArgs(argv) {
	const args = {
		pr: null,
		bump: null,
		repo: null,
		dryRun: false,
		draft: false,
		push: true,
	};
	for (let index = 0; index < argv.length; index += 1) {
		const arg = argv[index];
		if (arg === "--pr") args.pr = Number(argv[++index]);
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
	if (args.bump && !["patch", "minor", "major"].includes(args.bump))
		throw new Error("--bump must be patch, minor or major");
	return args;
}

function run(command, args, options = {}) {
	return execFileSync(command, args, {
		cwd: ROOT,
		encoding: "utf8",
		stdio: options.stdio ?? ["ignore", "pipe", "pipe"],
	}).trim();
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

export function classifyBump(pr) {
	const labels = (pr.labels ?? []).map((label) =>
		(typeof label === "string" ? label : (label.name ?? "")).toLowerCase().trim(),
	);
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

function cleanBody(body) {
	return (body ?? "")
		.replace(/<!--[\s\S]*?-->/g, "")
		.replace(/\r\n/g, "\n")
		.trim();
}

export function buildChangelogEntry({ version, pr, date }) {
	const body = cleanBody(pr.body) || pr.title;
	return [
		`## v${version} - ${date}`,
		"",
		body,
		"",
		`[#${pr.number}](${pr.url}) by @${pr.author?.login ?? "unknown"}`,
		"",
		"",
	].join("\n");
}

function buildReleaseNotes({ version, pr }) {
	const body = cleanBody(pr.body) || pr.title;
	return `${body}

---

**Version:** v${version}
**Pull request:** [#${pr.number}](${pr.url})
`;
}

function repoFromRemote() {
	const remote = succeeds("git", ["remote", "get-url", "fork"]) ? "fork" : "origin";
	const url = run("git", ["remote", "get-url", remote]);
	const match = /github\.com[:/]([^/]+)\/([^/.]+?)(?:\.git)?$/.exec(url);
	if (!match) throw new Error(`Cannot read a GitHub repository from ${remote}: ${url}`);
	return { repo: `${match[1]}/${match[2]}`, remote };
}

function resolvePr({ pr, repo, branch }) {
	if (pr) return ghJson(["pr", "view", String(pr), "--repo", repo, "--json", PR_FIELDS]);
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
		"15",
		"--json",
		`${PR_FIELDS},mergeCommit`,
	]);
	const head = run("git", ["rev-parse", "HEAD"]);
	const found = merged.find(
		(entry) =>
			entry.mergeCommit?.oid &&
			succeeds("git", ["merge-base", "--is-ancestor", entry.mergeCommit.oid, head]),
	);
	if (!found) throw new Error(`No merged PR found in ${branch}. Pass --pr <number>.`);
	return found;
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
	const pr = resolvePr({ pr: args.pr, repo, branch });
	if (!pr.mergedAt) throw new Error(`PR #${pr.number} is not merged yet.`);
	const bump = args.bump ?? classifyBump(pr);
	const version = nextVersion(
		JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8")).version,
		bump,
	);
	const tag = `v${version}`;
	if (succeeds("git", ["rev-parse", "-q", "--verify", `refs/tags/${tag}`]))
		throw new Error(`${tag} already exists.`);

	const date = new Date().toISOString().slice(0, 10);
	const entry = buildChangelogEntry({ version, pr, date });
	const notes = buildReleaseNotes({ version, pr });

	console.log(`PR #${pr.number}: ${pr.title}`);
	console.log(`Bump: ${bump} -> ${tag}\n`);
	console.log(entry);

	if (args.dryRun) return;

	run(
		process.platform === "win32" ? "npm.cmd" : "npm",
		["version", version, "--no-git-tag-version", "--allow-same-version"],
		{ stdio: "inherit" },
	);
	updateChangelog(entry);
	run("git", ["add", "package.json", "package-lock.json", "CHANGELOG.md"]);
	run("git", ["commit", "-m", `chore(release): ${tag}`, "-m", pr.title]);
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
	console.log(`\nReleased ${tag} on ${repo}.`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
	main().catch((error) => {
		console.error(error instanceof Error ? error.message : error);
		process.exit(1);
	});
}
