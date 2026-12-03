// Copies ffmpeg/ffprobe into the Tauri resource folder when they are available.
// Packaged builds then work without a system install. Missing tools are ignored
// so development builds can still fall back to PATH.
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const target = join(root, "src-tauri", "resources");
mkdirSync(target, { recursive: true });

for (const name of ["ffmpeg", "ffprobe"]) {
	const source = findOnPath(name);
	if (!source) {
		console.warn(`[media] ${name} not found on PATH; packaged builds will need it at runtime`);
		continue;
	}
	const destination = join(target, `${name}.exe`);
	copyFileSync(source, destination);
	console.log(`[media] bundled ${name}: ${source}`);
}

function findOnPath(name) {
	try {
		const output = execFileSync("where", [`${name}.exe`], { encoding: "utf8" });
		const first = output
			.split(/\r?\n/)
			.map((line) => line.trim())
			.find(Boolean);
		if (!first) return null;
		// Chocolatey shims are tiny wrappers; resolve them to the real tool when
		// the package directory is available.
		if (existsSync(first) && /chocolatey/i.test(first)) {
			const lib = join(dirname(dirname(first)), "lib", "ffmpeg", "tools", "ffmpeg", "bin", `${name}.exe`);
			if (existsSync(lib)) return lib;
		}
		return existsSync(first) ? first : null;
	} catch {
		return null;
	}
}
