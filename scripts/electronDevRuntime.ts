import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";

export function getElectronDevArgs(): string[] {
	// Do not enable RunVideoCaptureServiceInBrowserProcess: on macOS it crashes
	// the main process (SIGTRAP) as soon as a microphone or camera stream is
	// requested. Reproduced with Electron 43.8 and 43.10 on macOS 27.
	return [".", "--no-sandbox"];
}

/** Restore the launch metadata changed by earlier Recordly dev runs. */
export function prepareElectronDevRuntime(projectRoot: string): void {
	if (process.platform !== "darwin") return;
	const require = createRequire(path.join(projectRoot, "package.json"));
	const executable = require("electron") as string;
	const infoPlist = path.resolve(path.dirname(executable), "..", "Info.plist");
	const current = spawnSync(
		"/usr/bin/plutil",
		["-extract", "LSUIElement", "raw", "-o", "-", infoPlist],
		{
			encoding: "utf8",
		},
	);
	if (current.status !== 0 || current.stdout.trim() !== "true") return;
	const result = spawnSync("/usr/bin/plutil", ["-remove", "LSUIElement", infoPlist], {
		encoding: "utf8",
	});
	if (result.status !== 0) {
		throw new Error(
			`Could not configure macOS Electron launch identity: ${result.stderr || result.error}`,
		);
	}
}
