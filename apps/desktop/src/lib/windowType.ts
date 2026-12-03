export type WindowType =
	| "editor"
	| "hud-overlay"
	| "source-selector"
	| "countdown"
	| "update-toast"
	| "capture-picker"
	| "onboarding"
	| "onboarding-intro"
	| "permission-accessory";

const WINDOW_TYPES: ReadonlySet<string> = new Set<WindowType>([
	"editor",
	"hud-overlay",
	"source-selector",
	"countdown",
	"update-toast",
	"capture-picker",
	"onboarding",
	"onboarding-intro",
	"permission-accessory",
]);

/** The reference app selects a surface with `?windowType=...`. Keep that contract. */
export function getWindowType(): WindowType {
	const value = new URLSearchParams(window.location.search).get("windowType");
	return value && WINDOW_TYPES.has(value) ? (value as WindowType) : "editor";
}
