import { describe, expect, it } from "vitest";
import {
	getAnnotationTrackIndex,
	getAnnotationTrackRowId,
	getAudioTrackIndex,
	getAudioTrackRowId,
	getZoomTrackIndex,
	getZoomTrackRowId,
	isAnnotationTrackRowId,
	isAudioTrackRowId,
	isZoomTrackRowId,
} from "./rows";

describe("timeline core/rows", () => {
	it("builds and parses annotation rows", () => {
		expect(getAnnotationTrackRowId(2.9)).toBe("row-annotation-2");
		expect(getAnnotationTrackRowId(-5)).toBe("row-annotation-0");
		expect(getAnnotationTrackIndex("row-annotation-4")).toBe(4);
		expect(getAnnotationTrackIndex("row-annotation")).toBe(0);
		expect(isAnnotationTrackRowId("row-annotation")).toBe(true);
		expect(isAnnotationTrackRowId("row-annotation-1")).toBe(true);
	});

	it("handles invalid annotation row IDs safely", () => {
		expect(getAnnotationTrackIndex("row-annotation-foo")).toBe(0);
		expect(getAnnotationTrackIndex("other")).toBe(0);
		expect(isAnnotationTrackRowId("row-audio-1")).toBe(false);
	});

	it("builds and parses audio rows", () => {
		expect(getAudioTrackRowId(1.2)).toBe("row-audio-1");
		expect(getAudioTrackRowId(-3)).toBe("row-audio-0");
		expect(getAudioTrackIndex("row-audio-3")).toBe(3);
		expect(getAudioTrackIndex("row-audio")).toBe(0);
		expect(isAudioTrackRowId("row-audio")).toBe(true);
		expect(isAudioTrackRowId("row-audio-1")).toBe(true);
	});

	it("handles invalid audio row IDs safely", () => {
		expect(getAudioTrackIndex("row-audio-foo")).toBe(0);
		expect(getAudioTrackIndex("other")).toBe(0);
		expect(isAudioTrackRowId("row-annotation-1")).toBe(false);
	});

	it("builds and parses zoom rows, keeping track 0 on the bare row id", () => {
		expect(getZoomTrackRowId(0)).toBe("row-zoom");
		expect(getZoomTrackRowId(2.9)).toBe("row-zoom-2");
		expect(getZoomTrackRowId(-5)).toBe("row-zoom");
		expect(getZoomTrackIndex("row-zoom-3")).toBe(3);
		expect(getZoomTrackIndex("row-zoom")).toBe(0);
		expect(getZoomTrackIndex("row-zoom-foo")).toBe(0);
		expect(isZoomTrackRowId("row-zoom")).toBe(true);
		expect(isZoomTrackRowId("row-zoom-1")).toBe(true);
		expect(isZoomTrackRowId("row-audio-1")).toBe(false);
	});
});
