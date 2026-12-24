import { beforeEach, expect, it, vi } from "vitest";

vi.mock("electron", () => ({ BrowserWindow: { getAllWindows: () => [] } }));
vi.mock("../paths/binaries", () => ({
	ensureNativeCursorMonitorBinary: vi.fn(),
	getCursorMonitorExePath: vi.fn(),
}));
vi.mock("./interaction", () => ({
	recordCursorMouseDown: vi.fn(),
	recordCursorMouseUp: vi.fn(),
	recordCursorTyping: vi.fn(),
}));

import { currentCursorVisualType, setNativeCursorMonitorOutputBuffer } from "../state";
import { recordCursorMouseDown, recordCursorMouseUp, recordCursorTyping } from "./interaction";
import { handleCursorMonitorStdout } from "./monitor";

beforeEach(() => {
	vi.clearAllMocks();
	setNativeCursorMonitorOutputBuffer("");
});

it("preserves left/right/middle button transitions across fragmented native output", () => {
	handleCursorMonitorStdout(Buffer.from("INTERACTION:mousedown:1\nINTERACTION:mouse"));
	handleCursorMonitorStdout(
		Buffer.from(
			"up:1\nINTERACTION:mousedown:2\nINTERACTION:mouseup:2\nINTERACTION:mousedown:3\nINTERACTION:mouseup:3\n",
		),
	);
	expect(vi.mocked(recordCursorMouseDown).mock.calls).toEqual([[1], [2], [3]]);
	expect(vi.mocked(recordCursorMouseUp).mock.calls).toEqual([[1], [2], [3]]);
});

it("retains compatibility with native helpers that omit button identity", () => {
	handleCursorMonitorStdout(Buffer.from("INTERACTION:mousedown\nINTERACTION:mouseup\n"));
	expect(recordCursorMouseDown).toHaveBeenCalledWith(1);
	expect(recordCursorMouseUp).toHaveBeenCalledWith(undefined);
});

it("routes native typing activity without key details across fragmented output", () => {
	handleCursorMonitorStdout(Buffer.from("INTERACTION:typ"));
	handleCursorMonitorStdout(
		Buffer.from("ing\nINTERACTION:typing\nINTERACTION:typing:412.5:236.25\n"),
	);
	expect(vi.mocked(recordCursorTyping).mock.calls).toEqual([
		[],
		[],
		[undefined, { x: 412.5, y: 236.25 }],
	]);
});

it.each(["move", "resize-nwse", "resize-nesw"])("keeps native %s cursor state", (type) => {
	handleCursorMonitorStdout(Buffer.from(`STATE:${type}\nSTATE:unsupported\n`));
	expect(currentCursorVisualType).toBe(type);
});
