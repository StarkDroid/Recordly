import { getSquircleSvgPath } from "./squircle";

export type WebcamShape = "squircle" | "circle" | "rectangle";

export const WEBCAM_SQUIRCLE_EXPONENT = 2.4;

export const WEBCAM_SHAPES: Array<{ id: WebcamShape; label: string }> = [
	{ id: "squircle", label: "Square" },
	{ id: "circle", label: "Circle" },
	{ id: "rectangle", label: "Rectangle" },
];

function clamp(value: number, min: number, max: number) {
	return Math.min(max, Math.max(min, value));
}

/** Corner radius in pixels for a 0-100 roundness value. */
export function webcamCornerRadius(
	roundness: number,
	width: number,
	height: number,
	shape: WebcamShape,
): number {
	const shortEdge = Math.max(0, Math.min(width, height));
	if (shape === "circle") return shortEdge / 2;
	return (shortEdge / 2) * (clamp(roundness, 0, 100) / 100);
}

/** CSS clip-path matching the exported webcam mask. */
export function webcamClipPath(
	roundness: number,
	width: number,
	height: number,
	shape: WebcamShape,
): string {
	if (shape === "circle") return "circle(50% at 50% 50%)";
	const radius = webcamCornerRadius(roundness, width, height, shape);
	if (radius <= 0.5) return "none";
	if (shape === "rectangle") return `inset(0 round ${radius}px)`;
	return `path('${getSquircleSvgPath({
		x: 0,
		y: 0,
		width,
		height,
		radius,
		exponent: WEBCAM_SQUIRCLE_EXPONENT,
	})}')`;
}
