/**
 * One persisted settings store shared by every window.
 *
 * Windows are separate webviews, so localStorage is the transport between
 * them; the `storage` event keeps open windows in sync.
 */

export type ThemeMode = "system" | "dark" | "light";
export type MotionPreset = "default" | "subtle" | "dynamic";

export interface AppSettings {
	theme: ThemeMode;
	language: string;
	reduceMotion: boolean;
	launchAtLogin: boolean;
	hideDockWhileRecording: boolean;
	hideFromTaskbar: boolean;
	countdown: number;
	systemAudio: boolean;
	microphone: boolean;
	camera: boolean;
	captureCursor: boolean;
	hideControlsFromCapture: boolean;
	microphoneName: string;
	cameraName: string;
	webcamShape: "squircle" | "circle" | "rectangle";
	webcamRoundness: number;
	webcamX: number;
	webcamY: number;
	webcamPreviewHidden: boolean;
	frameRate: 30 | 60;
	bitrateMbps: 8 | 12 | 20;
	autoZoom: boolean;
	connectZooms: boolean;
	animatedZoom: boolean;
	cursorSmoothing: boolean;
	motionPreset: MotionPreset;
	hardwareAcceleration: boolean;
	diagnostics: boolean;
}

const STORAGE_KEY = "recordly.settings.v1";

const DEFAULTS: AppSettings = {
	theme: "dark",
	language: "en",
	reduceMotion: false,
	launchAtLogin: false,
	hideDockWhileRecording: false,
	hideFromTaskbar: false,
	countdown: 0,
	systemAudio: true,
	microphone: false,
	camera: false,
	captureCursor: true,
	hideControlsFromCapture: true,
	microphoneName: "",
	cameraName: "",
	webcamShape: "squircle",
	webcamRoundness: 69,
	webcamX: 0.86,
	webcamY: 0.82,
	webcamPreviewHidden: false,
	frameRate: 60,
	bitrateMbps: 20,
	autoZoom: true,
	connectZooms: true,
	animatedZoom: true,
	cursorSmoothing: true,
	motionPreset: "default",
	hardwareAcceleration: true,
	diagnostics: true,
};

function readLegacy(): Partial<AppSettings> {
	const legacy: Partial<AppSettings> = {};
	const countdown = Number.parseInt(localStorage.getItem("recordly.launch.countdown") ?? "", 10);
	if (Number.isFinite(countdown)) legacy.countdown = countdown;
	const microphoneName = localStorage.getItem("recordly.audio.microphoneName");
	if (microphoneName) legacy.microphoneName = microphoneName;
	const cameraName = localStorage.getItem("recordly.video.cameraName");
	if (cameraName) legacy.cameraName = cameraName;
	return legacy;
}

function sanitize(value: unknown): Partial<AppSettings> {
	if (!value || typeof value !== "object") return {};
	const raw = value as Record<string, unknown>;
	const clean: Partial<AppSettings> = {};
	for (const key of Object.keys(DEFAULTS) as Array<keyof AppSettings>) {
		const fallback = DEFAULTS[key];
		const candidate = raw[key];
		if (typeof fallback === "boolean" && typeof candidate === "boolean") {
			(clean as Record<string, unknown>)[key] = candidate;
		} else if (typeof fallback === "number" && typeof candidate === "number") {
			(clean as Record<string, unknown>)[key] = candidate;
		} else if (typeof fallback === "string" && typeof candidate === "string") {
			(clean as Record<string, unknown>)[key] = candidate;
		}
	}
	if (clean.theme && !["system", "dark", "light"].includes(clean.theme)) clean.theme = "dark";
	if (clean.frameRate && ![30, 60].includes(clean.frameRate)) clean.frameRate = 60;
	if (clean.bitrateMbps && ![8, 12, 20].includes(clean.bitrateMbps)) clean.bitrateMbps = 20;
	if (clean.motionPreset && !["default", "subtle", "dynamic"].includes(clean.motionPreset)) {
		clean.motionPreset = "default";
	}
	if (
		clean.webcamShape &&
		!["squircle", "circle", "rectangle"].includes(clean.webcamShape)
	) {
		clean.webcamShape = "squircle";
	}
	if (clean.webcamRoundness !== undefined) {
		clean.webcamRoundness = Math.max(0, Math.min(100, clean.webcamRoundness));
	}
	if (clean.webcamX !== undefined) clean.webcamX = Math.max(0, Math.min(1, clean.webcamX));
	if (clean.webcamY !== undefined) clean.webcamY = Math.max(0, Math.min(1, clean.webcamY));
	return clean;
}

function load(): AppSettings {
	let stored: unknown = null;
	try {
		stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
	} catch {
		stored = null;
	}
	return { ...DEFAULTS, ...readLegacy(), ...sanitize(stored) };
}

export const settings = $state<AppSettings>(load());

export function updateSettings(patch: Partial<AppSettings>): void {
	Object.assign(settings, patch);
	persistSettings();
}

export function persistSettings(): void {
	try {
		localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...settings }));
	} catch {
		// Storage can be unavailable in a locked-down webview; keep memory state.
	}
}

/** Re-read the store after another window wrote it. */
export function reloadSettings(): void {
	Object.assign(settings, load());
}

let systemThemeQuery: MediaQueryList | null = null;

export function resolvedTheme(): "dark" | "light" {
	if (settings.theme !== "system") return settings.theme;
	if (typeof window === "undefined" || !window.matchMedia) return "dark";
	return window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
}

export function applyTheme(): void {
	if (typeof document === "undefined") return;
	const theme = resolvedTheme();
	const root = document.documentElement;
	root.classList.toggle("dark", theme === "dark");
	root.classList.toggle("light", theme === "light");
	root.dataset.theme = theme;
	root.dataset.reduceMotion = String(settings.reduceMotion);
	root.style.colorScheme = theme;
}

/** Apply the theme now and keep following the OS while "system" is selected. */
export function startThemeSync(): () => void {
	applyTheme();
	if (typeof window === "undefined" || !window.matchMedia) return () => undefined;
	systemThemeQuery ??= window.matchMedia("(prefers-color-scheme: light)");
	const onChange = () => {
		if (settings.theme === "system") applyTheme();
	};
	systemThemeQuery.addEventListener("change", onChange);
	const onStorage = (event: StorageEvent) => {
		if (event.key === STORAGE_KEY) {
			reloadSettings();
			applyTheme();
		}
	};
	window.addEventListener("storage", onStorage);
	return () => {
		systemThemeQuery?.removeEventListener("change", onChange);
		window.removeEventListener("storage", onStorage);
	};
}

export function motionDuration(ms: number): number {
	if (settings.reduceMotion) return 0;
	if (settings.motionPreset === "dynamic") return Math.round(ms * 0.8);
	if (settings.motionPreset === "subtle") return Math.round(ms * 1.2);
	return ms;
}
