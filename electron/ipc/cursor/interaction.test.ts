import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("electron", () => ({
	app: {
		getPath: vi.fn(() => "/tmp"),
		setPath: vi.fn(),
		isReady: vi.fn(() => true),
	},
}));

vi.mock("../../windows", () => ({
	getHudOverlayInteractiveBounds: vi.fn(),
	getHudOverlayWindow: vi.fn(() => ({
		isVisible: () => true,
		isMinimized: () => false,
	})),
}));

vi.mock("../utils", () => ({
	getScreen: vi.fn(),
}));

const mockTelemetryState = vi.hoisted(() => ({ paused: false }));

vi.mock("./telemetry", () => ({
	getCursorCaptureElapsedMs: (ms?: number) => ms ?? 42,
	getCursorScreenPoint: vi.fn(),
	getNormalizedCursorPoint: () => ({ cx: 0.2, cy: 0.3 }),
	normalizeScreenPoint: vi.fn(() => ({ cx: 0.4, cy: 0.6 })),
	isCursorCapturePaused: () => mockTelemetryState.paused,
	pushCursorSample: vi.fn(),
}));

import { getHudOverlayInteractiveBounds } from "../../windows";
import { setIsCursorCaptureActive, setLastLeftClick } from "../state";
import {
	isTypingHookKey,
	recordCursorMouseDown,
	recordCursorTyping,
	repairBundledUiohookBinaryForCurrentArch,
	shouldStartGlobalInteractionHook,
	stopInteractionCapture,
} from "./interaction";
import { getCursorScreenPoint, normalizeScreenPoint, pushCursorSample } from "./telemetry";

describe("recordCursorMouseDown with recording overlays", () => {
	afterEach(() => {
		setIsCursorCaptureActive(false);
		setLastLeftClick(null);
		vi.clearAllMocks();
	});

	it("does not rewind the double-click interval when a touch arrives late", () => {
		setIsCursorCaptureActive(true);
		recordCursorMouseDown(1, 1100);
		recordCursorMouseDown(1, 1000);
		recordCursorMouseDown(1, 1400);
		expect(pushCursorSample).toHaveBeenLastCalledWith(
			0.2,
			0.3,
			1400,
			"double-click",
			undefined,
			1,
		);
	});
	it("keeps delayed clicks 400 ms apart distinct", () => {
		setIsCursorCaptureActive(true);
		recordCursorMouseDown(1, 1000);
		recordCursorMouseDown(1, 1400);
		expect(pushCursorSample).toHaveBeenLastCalledWith(0.2, 0.3, 1400, "click", undefined, 1);
	});
	it("skips clicks on the HUD and webcam preview and records clicks outside both", () => {
		setIsCursorCaptureActive(true);
		setLastLeftClick(null);
		vi.mocked(getHudOverlayInteractiveBounds).mockReturnValue([
			{ left: 100, top: 100, right: 400, bottom: 150 },
			{ left: 450, top: 200, right: 550, bottom: 300 },
		]);
		vi.mocked(getCursorScreenPoint)
			.mockReturnValueOnce({ x: 200, y: 125 })
			.mockReturnValueOnce({ x: 500, y: 250 })
			.mockReturnValueOnce({ x: 425, y: 180 });

		recordCursorMouseDown(1);
		recordCursorMouseDown(1);
		expect(pushCursorSample).not.toHaveBeenCalled();

		recordCursorMouseDown(1);
		expect(pushCursorSample).toHaveBeenCalledExactlyOnceWith(
			0.2,
			0.3,
			42,
			"click",
			undefined,
			1,
		);
	});
});

describe("recordCursorTyping", () => {
	beforeEach(() => {
		vi.mocked(getHudOverlayInteractiveBounds).mockReset();
		vi.mocked(getCursorScreenPoint).mockReset();
	});
	afterEach(() => {
		mockTelemetryState.paused = false;
		setIsCursorCaptureActive(false);
		stopInteractionCapture();
		vi.mocked(getHudOverlayInteractiveBounds).mockReset();
		vi.mocked(getCursorScreenPoint).mockReset();
		vi.clearAllMocks();
	});

	it("throttles generic typing samples at the pointer position", () => {
		setIsCursorCaptureActive(true);
		expect(recordCursorTyping(1000)).toBe(true);
		expect(recordCursorTyping(1040)).toBe(false);
		expect(recordCursorTyping(1080)).toBe(true);
		expect(vi.mocked(pushCursorSample).mock.calls).toEqual([
			[0.2, 0.3, 1000, "typing"],
			[0.2, 0.3, 1080, "typing"],
		]);

		stopInteractionCapture();
		expect(recordCursorTyping(1000)).toBe(true);
	});

	it("keeps the pointer position and attaches the caret location when reported", () => {
		setIsCursorCaptureActive(true);
		expect(recordCursorTyping(1000, { x: 300, y: 200 })).toBe(true);
		expect(normalizeScreenPoint).toHaveBeenCalledWith({ x: 300, y: 200 });
		expect(pushCursorSample).toHaveBeenCalledExactlyOnceWith(
			0.2,
			0.3,
			1000,
			"typing",
			undefined,
			undefined,
			{ cx: 0.4, cy: 0.6 },
		);
	});

	it("skips typing while inactive, paused or over the HUD", () => {
		expect(recordCursorTyping(1000)).toBe(false);

		setIsCursorCaptureActive(true);
		mockTelemetryState.paused = true;
		expect(recordCursorTyping(1000)).toBe(false);
		mockTelemetryState.paused = false;

		vi.mocked(getHudOverlayInteractiveBounds).mockReturnValue([
			{ left: 100, top: 100, right: 400, bottom: 150 },
		]);
		vi.mocked(getCursorScreenPoint)
			.mockReturnValueOnce({ x: 200, y: 125 })
			.mockReturnValueOnce({ x: 500, y: 250 });
		expect(recordCursorTyping(1000)).toBe(false);
		expect(recordCursorTyping(1080)).toBe(true);
		expect(pushCursorSample).toHaveBeenCalledExactlyOnceWith(0.2, 0.3, 1080, "typing");
	});

	it("filters modifier keys, shortcuts and navigation keys", () => {
		expect(isTypingHookKey({ keycode: 30 })).toBe(true);
		expect(isTypingHookKey({ keycode: 30, shiftKey: true })).toBe(true);
		expect(isTypingHookKey({ keycode: 30, ctrlKey: true })).toBe(false);
		expect(isTypingHookKey({ keycode: 30, altKey: true })).toBe(false);
		expect(isTypingHookKey({ keycode: 30, metaKey: true })).toBe(false);
		for (const keycode of [1, 15, 29, 42, 56, 58, 59, 68, 57416, 3675])
			expect(isTypingHookKey({ keycode })).toBe(false);
		expect(isTypingHookKey({})).toBe(false);
	});
});

describe("shouldStartGlobalInteractionHook", () => {
	it("does not start the synchronous uiohook event tap on macOS", () => {
		expect(shouldStartGlobalInteractionHook("darwin")).toBe(false);
	});

	it("keeps global interaction capture enabled on Windows and on an X11 display", () => {
		expect(shouldStartGlobalInteractionHook("win32", {})).toBe(true);
		expect(shouldStartGlobalInteractionHook("linux", { DISPLAY: ":0" })).toBe(true);
		expect(
			shouldStartGlobalInteractionHook("linux", {
				XDG_SESSION_TYPE: "x11",
				DISPLAY: ":0",
				WAYLAND_DISPLAY: "wayland-0",
			}),
		).toBe(true);
	});

	it.each([
		{ XDG_SESSION_TYPE: "wayland" },
		{ XDG_SESSION_TYPE: "wayland", DISPLAY: ":0" },
		{ WAYLAND_DISPLAY: "wayland-0", DISPLAY: ":0" },
		{ XDG_SESSION_TYPE: "x11" },
		{},
	])("skips the global X11 hook without an X11 session and display: %j", (env) => {
		expect(shouldStartGlobalInteractionHook("linux", env)).toBe(false);
	});
});

describe("repairBundledUiohookBinaryForCurrentArch", () => {
	const tempRoots: string[] = [];

	afterEach(async () => {
		await Promise.all(
			tempRoots
				.splice(0)
				.map((tempRoot) => fs.rm(tempRoot, { recursive: true, force: true })),
		);
	});

	it("promotes the bundled darwin-arm64 prebuild over a stale incompatible build", async () => {
		const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "recordly-uiohook-"));
		tempRoots.push(tempRoot);

		const packageRoot = path.join(tempRoot, "uiohook-napi");
		const prebuildPath = path.join(packageRoot, "prebuilds", "darwin-arm64", "node.napi.node");
		const buildPath = path.join(packageRoot, "build", "Release", "uiohook_napi.node");
		await fs.mkdir(path.dirname(prebuildPath), { recursive: true });
		await fs.mkdir(path.dirname(buildPath), { recursive: true });
		await fs.writeFile(prebuildPath, "arm64-prebuild");
		await fs.writeFile(buildPath, "x64-build");

		const log = vi.fn();
		const repaired = repairBundledUiohookBinaryForCurrentArch(
			Object.assign(
				new Error(
					"mach-o file, but is an incompatible architecture (have 'x86_64', need 'arm64')",
				),
				{
					code: "ERR_DLOPEN_FAILED",
				},
			),
			{ packageRoot, platform: "darwin", arch: "arm64", log },
		);

		expect(repaired).toBe(true);
		expect(await fs.readFile(buildPath, "utf8")).toBe("arm64-prebuild");
		expect(log).toHaveBeenCalledWith(
			"[CursorTelemetry] Repaired stale uiohook-napi binary using bundled darwin-arm64 prebuild.",
		);
	});

	it("does not rewrite binaries for unrelated load failures", async () => {
		const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "recordly-uiohook-"));
		tempRoots.push(tempRoot);

		const packageRoot = path.join(tempRoot, "uiohook-napi");
		const buildPath = path.join(packageRoot, "build", "Release", "uiohook_napi.node");
		await fs.mkdir(path.dirname(buildPath), { recursive: true });
		await fs.writeFile(buildPath, "existing-build");

		const repaired = repairBundledUiohookBinaryForCurrentArch(
			Object.assign(new Error("some other dlopen failure"), {
				code: "ERR_DLOPEN_FAILED",
			}),
			{ packageRoot, platform: "darwin", arch: "arm64" },
		);

		expect(repaired).toBe(false);
		expect(await fs.readFile(buildPath, "utf8")).toBe("existing-build");
	});
});
