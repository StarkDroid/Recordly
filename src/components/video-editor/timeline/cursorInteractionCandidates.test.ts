import { describe, expect, it } from "vitest";
import type { CursorTelemetryPoint } from "../types";
import {
	detectInteractionCandidates,
	detectZoomDwellCandidates,
} from "./cursorInteractionCandidates";

describe("detectInteractionCandidates", () => {
	it("turns typing activity into explicit pointer-focused candidates without click presses", () => {
		const samples: CursorTelemetryPoint[] = [
			{
				timeMs: 100,
				cx: 0.2,
				cy: 0.3,
				interactionType: "typing",
				typingFocus: { cx: 0.6, cy: 0.7 },
			},
			{ timeMs: 180, cx: 0.25, cy: 0.35, interactionType: "typing" },
		];
		expect(detectInteractionCandidates(samples, 1000)).toEqual([
			{
				centerTimeMs: 100,
				focus: { cx: 0.6, cy: 0.7 },
				strength: 2000,
				kind: "typing",
				source: "explicit",
			},
			{
				centerTimeMs: 180,
				focus: { cx: 0.25, cy: 0.35 },
				strength: 2000,
				kind: "typing",
				source: "explicit",
			},
		]);
	});

	it("keeps clicks and typing as distinct explicit interaction kinds", () => {
		const samples: CursorTelemetryPoint[] = [
			{ timeMs: 100, cx: 0.2, cy: 0.3, interactionType: "click", mouseButton: 1 },
			{ timeMs: 150, cx: 0.2, cy: 0.3, interactionType: "mouseup", mouseButton: 1 },
			{ timeMs: 300, cx: 0.2, cy: 0.3, interactionType: "typing" },
		];
		expect(
			detectInteractionCandidates(samples, 1000)
				.filter((candidate) => candidate.source === "explicit")
				.map((candidate) => [candidate.kind, candidate.centerTimeMs]),
		).toEqual([
			["text-field-click", 100],
			["typing", 300],
		]);
	});
});

describe("detectZoomDwellCandidates", () => {
	it("measures a visible dwell through the hide timestamp while excluding the hidden sample position", () => {
		const samples: CursorTelemetryPoint[] = [
			{ timeMs: 0, cx: 0.2, cy: 0.4, cursorVisible: true },
			{ timeMs: 300, cx: 0.2, cy: 0.4 },
			{ timeMs: 600, cx: 0.9, cy: 0.9, cursorVisible: false },
		];

		expect(detectZoomDwellCandidates(samples)).toEqual([
			{
				centerTimeMs: 300,
				focus: { cx: 0.2, cy: 0.4 },
				strength: 600,
			},
		]);
	});

	it("preserves existing endpoints for movement boundaries and trailing visible runs", () => {
		const samples: CursorTelemetryPoint[] = [
			{ timeMs: 0, cx: 0.1, cy: 0.1, cursorVisible: true },
			{ timeMs: 500, cx: 0.1, cy: 0.1 },
			{ timeMs: 700, cx: 0.6, cy: 0.6 },
			{ timeMs: 1300, cx: 0.6, cy: 0.6 },
		];

		expect(detectZoomDwellCandidates(samples)).toEqual([
			{
				centerTimeMs: 250,
				focus: { cx: 0.1, cy: 0.1 },
				strength: 500,
			},
			{
				centerTimeMs: 1000,
				focus: { cx: 0.6, cy: 0.6 },
				strength: 600,
			},
		]);
	});
});
