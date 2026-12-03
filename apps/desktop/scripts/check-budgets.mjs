import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(root, "dist");

const budgets = {
	js: 250 * 1024,
	css: 80 * 1024,
	fonts: 1_500 * 1024,
	total: 3 * 1024 * 1024,
};

async function walk(directory) {
	const entries = await readdir(directory, { withFileTypes: true });
	const files = [];
	for (const entry of entries) {
		const fullPath = path.join(directory, entry.name);
		if (entry.isDirectory()) {
			files.push(...(await walk(fullPath)));
		} else {
			files.push(fullPath);
		}
	}
	return files;
}

function classify(file) {
	const extension = path.extname(file).toLowerCase();
	if (extension === ".js" || extension === ".mjs") return "js";
	if (extension === ".css") return "css";
	if (extension === ".ttf" || extension === ".woff" || extension === ".woff2") return "fonts";
	return "other";
}

const totals = { js: 0, css: 0, fonts: 0, other: 0, total: 0 };

let files;
try {
	files = await walk(dist);
} catch {
	console.error(`Bundle budget: ${dist} does not exist. Run "npm run build" first.`);
	process.exit(1);
}

for (const file of files) {
	const kind = classify(file);
	const contents = await readFile(file);
	const size = (await stat(file)).size;
	const compressed = gzipSync(contents, { level: 9 }).length;
	totals[kind] += compressed;
	totals.total += size;
}

const rows = Object.entries(budgets).map(([key, budget]) => {
	const actual = totals[key];
	const status = actual <= budget ? "ok" : "over";
	return { key, actual, budget, status };
});

const format = (bytes) => `${(bytes / 1024).toFixed(1)} KB`;
console.log("Bundle budget (gzip for JS/CSS/fonts, raw for total)");
for (const row of rows) {
	console.log(
		`  ${row.key.padEnd(6)} ${format(row.actual).padStart(10)} / ${format(row.budget).padStart(10)}  ${row.status}`,
	);
}

const failed = rows.filter((row) => row.status === "over");
if (failed.length > 0) {
	console.error(`Bundle budget exceeded: ${failed.map((row) => row.key).join(", ")}`);
	process.exit(1);
}
