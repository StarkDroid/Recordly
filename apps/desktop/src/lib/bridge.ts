import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type { WindowType } from "./windowType";

export interface CoreInfo {
	version: string;
	capture: boolean;
	audio: boolean;
	cursor: boolean;
	export: boolean;
}

export interface WindowInfo {
	kind: WindowType;
	label: string;
	visible: boolean;
}

export interface MonitorInfo {
	name: string | null;
	x: number;
	y: number;
	width: number;
	height: number;
	workX: number;
	workY: number;
	workWidth: number;
	workHeight: number;
	scaleFactor: number;
	primary: boolean;
}

export interface PermissionStatus {
	platform: "win32" | "darwin" | "linux";
	screen: "granted" | "denied" | "unknown";
	accessibility: "granted" | "denied" | "unknown";
	microphone: "granted" | "denied" | "unknown";
	camera: "granted" | "denied" | "unknown";
	onboardingRequired: boolean;
	canRequest: boolean;
}

export interface RecordingState {
	recording: boolean;
	sourceName: string;
}

export interface CaptureSource {
	id: string;
	name: string;
	kind: "screen" | "window";
	thumbnail: string | null;
	displayId: string | null;
	appName: string | null;
}

export interface SourceSelection {
	id: string;
	name: string;
}

export interface RecordingInfo {
	path: string;
	sourceId: string;
	sourceName: string;
}

export interface AudioOptions {
	microphone: boolean;
	systemAudio: boolean;
	microphoneName?: string | null;
}

export interface VideoOptions {
	frameRate: 30 | 60;
	bitrate: number;
	captureCursor?: boolean;
	excludeHud?: boolean;
}

export interface AudioInputDevice {
	name: string;
	isDefault: boolean;
}

export interface BundledWallpaper {
	name: string;
	path: string;
	isVideo: boolean;
}

export interface OnboardingMedia {
	demo: string | null;
	soundtrack: string | null;
}

export interface RecordingFinished {
	path: string | null;
	error: string | null;
	durationMs: number;
	cursorPath: string | null;
	thumbnailPath: string | null;
}

export interface RecordingEntry {
	path: string;
	name: string;
	thumbnail: string | null;
	cursor: string | null;
	webcam: string | null;
	createdAtMs: number;
	sizeBytes: number;
}

export interface LibraryHealth {
	orphanedSidecars: string[];
	orphanedBytes: number;
	unsavedProjects: number;
}

export interface ExportOptions {
	input: string;
	output: string;
	trimStart: number;
	trimEnd: number;
	format: "mp4" | "gif";
	width?: number;
	height?: number;
	fps?: number;
	overlays?: Array<{
		kind: string;
		start: number;
		end: number;
		text: string;
		x: number;
		y: number;
		size: number;
		color: string;
		background?: string;
	}>;
	annotations?: Array<{
		kind: string;
		start: number;
		end: number;
		text: string;
		src: string | null;
		x: number;
		y: number;
		w: number;
		h: number;
		size: number;
		color: string;
	}>;
	scene?: {
		wallpaper: string | null;
		padding: number;
		radius: number;
		shadow: number;
		blur: number;
		removeBackground: boolean;
	};
	cursor?: {
		path: string;
		style: string;
		size: number;
		clickEffect: string;
		scaleOnClick: boolean;
		hideWhenIdle: boolean;
	} | null;
	zooms?: Array<{
		start: number;
		end: number;
		scale: number;
		x: number;
		y: number;
	}>;
	volume?: number;
	muted?: boolean;
	fadeIn?: number;
	fadeOut?: number;
	crop?: { x: number; y: number; w: number; h: number };
	webcam?: {
		path: string;
		size: number;
		x: number;
		y: number;
		mirror: boolean;
		radius: number;
		shape?: "squircle" | "circle" | "rectangle";
	} | null;
}

export interface HudRegion {
	x: number;
	y: number;
	width: number;
	height: number;
}

export function isTauri(): boolean {
	return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export function getAppVersion(): Promise<string> {
	return invoke<string>("app_version");
}

export function getCoreInfo(): Promise<CoreInfo> {
	return invoke<CoreInfo>("core_info");
}

export function openWindow(
	kind: WindowType,
	options: { permission?: "screen" | "accessibility"; seconds?: number } = {},
): Promise<WindowInfo[]> {
	return invoke<WindowInfo[]>("open_window", {
		kind,
		permission: options.permission ?? null,
		seconds: options.seconds ?? null,
	});
}

export function showWindow(kind: WindowType): Promise<WindowInfo[]> {
	return invoke<WindowInfo[]>("show_window", { kind });
}

export function hideWindow(kind: WindowType): Promise<void> {
	return invoke<void>("hide_window", { kind });
}

export function closeWindow(kind: WindowType): Promise<void> {
	return invoke<void>("close_window", { kind });
}

export function listWindows(): Promise<WindowInfo[]> {
	return invoke<WindowInfo[]>("list_windows");
}

export function listMonitors(): Promise<MonitorInfo[]> {
	return invoke<MonitorInfo[]>("list_monitors");
}

export function listCaptureSources(): Promise<CaptureSource[]> {
	return invoke<CaptureSource[]>("list_capture_sources");
}

export function finishOnboardingIntro(): Promise<void> {
	return invoke<void>("finish_onboarding_intro");
}

export function cancelCountdown(): Promise<void> {
	return invoke<void>("cancel_countdown");
}

export function showOnboardingIntro(): Promise<void> {
	return invoke<void>("show_onboarding_intro");
}

export function getPermissionStatus(): Promise<PermissionStatus> {
	return invoke<PermissionStatus>("permission_status");
}

export function getRecordingState(): Promise<RecordingState> {
	return invoke<RecordingState>("get_recording_state");
}

export function getSelectedSource(): Promise<SourceSelection | null> {
	return invoke<SourceSelection | null>("get_selected_source");
}

export function setSelectedSource(source: SourceSelection | null): Promise<SourceSelection | null> {
	return invoke<SourceSelection | null>("set_selected_source", { source });
}

export function startRecording(
	sourceId: string,
	sourceName: string,
	audio: AudioOptions,
	video: VideoOptions,
): Promise<RecordingInfo> {
	return invoke<RecordingInfo>("start_recording", {
		sourceId,
		sourceName,
		audio,
		video,
	});
}

export function listAudioInputs(): Promise<AudioInputDevice[]> {
	return invoke<AudioInputDevice[]>("list_audio_inputs");
}

export function getAudioLevel(): Promise<number> {
	return invoke<number>("get_audio_level");
}

export function startMicrophoneMonitor(microphoneName: string | null): Promise<void> {
	return invoke<void>("start_microphone_monitor", { microphoneName });
}

export function stopMicrophoneMonitor(): Promise<void> {
	return invoke<void>("stop_microphone_monitor");
}

export function listBundledWallpapers(): Promise<BundledWallpaper[]> {
	return invoke<BundledWallpaper[]>("list_bundled_wallpapers");
}

export function resourceDirectory(): Promise<string | null> {
	return invoke<string | null>("resource_directory");
}

export function getDesktopWallpaper(): Promise<string | null> {
	return invoke<string | null>("desktop_wallpaper");
}

export function getOnboardingMedia(): Promise<OnboardingMedia> {
	return invoke<OnboardingMedia>("onboarding_media");
}

export function getLaunchAtLogin(): Promise<boolean> {
	return invoke<boolean>("get_launch_at_login");
}

export function setLaunchAtLogin(enabled: boolean): Promise<boolean> {
	return invoke<boolean>("set_launch_at_login", { enabled });
}

export function stopRecording(discard = false): Promise<void> {
	return invoke<void>("stop_recording", { discard });
}

export function setRecordingPaused(paused: boolean): Promise<void> {
	return invoke<void>("set_recording_paused", { paused });
}

export interface CaptureArea {
	x: number;
	y: number;
	width: number;
	height: number;
}

export function acceptCaptureArea(area: CaptureArea): Promise<CaptureArea> {
	return invoke<CaptureArea>("accept_capture_area", { ...area });
}

export function setRecordingState(
	recording: boolean,
	sourceName?: string,
): Promise<RecordingState> {
	return invoke<RecordingState>("set_recording_state", {
		recording,
		sourceName: sourceName ?? null,
	});
}

export function setHudInteractiveRegions(regions: HudRegion[]): Promise<void> {
	return invoke<void>("set_hud_interactive_regions", { regions });
}

export function quitApp(): Promise<void> {
	return invoke<void>("quit_app");
}

export function listRecordings(): Promise<RecordingEntry[]> {
	return invoke<RecordingEntry[]>("list_recordings");
}

export function recordingsDirectory(): Promise<string> {
	return invoke<string>("recordings_directory");
}

export function setRecordingsDirectory(path: string): Promise<string> {
	return invoke<string>("set_recordings_directory", { path });
}

export function libraryHealth(): Promise<LibraryHealth> {
	return invoke<LibraryHealth>("library_health");
}

export function cleanupLibrary(): Promise<number> {
	return invoke<number>("cleanup_library");
}

export function deleteRecording(path: string): Promise<void> {
	return invoke<void>("delete_recording", { path });
}

export function revealRecording(path: string): Promise<void> {
	return invoke<void>("reveal_recording", { path });
}

export function importRecording(source: string): Promise<RecordingEntry> {
	return invoke<RecordingEntry>("import_recording", { source });
}

export function importWebcam(videoPath: string, source: string): Promise<string> {
	return invoke<string>("import_webcam", { videoPath, source });
}

export function importWallpaper(source: string): Promise<string> {
	return invoke<string>("import_wallpaper", { source });
}

export function ensureRecordingThumbnail(path: string): Promise<string | null> {
	return invoke<string | null>("ensure_recording_thumbnail", { path });
}

export function saveWebcam(videoPath: string, data: string): Promise<string> {
	return invoke<string>("save_webcam", { videoPath, data });
}

export function exportCaptions(
	videoPath: string,
	captions: Array<{ start: number; end: number; text: string }>,
	format: "srt" | "vtt",
): Promise<string> {
	return invoke<string>("export_captions", { videoPath, captions, format });
}

export function loadProject(videoPath: string): Promise<unknown | null> {
	return invoke<unknown | null>("load_project", { videoPath });
}

export function saveProject(videoPath: string, project: unknown): Promise<void> {
	return invoke<void>("save_project", { videoPath, project });
}

export function exportRecording(options: ExportOptions): Promise<string> {
	return invoke<string>("export_recording", { options });
}

export function cancelExport(): Promise<void> {
	return invoke<void>("cancel_export");
}

export function onExportProgress(handler: (progress: number) => void): Promise<UnlistenFn> {
	return listen<{ progress: number }>("export-progress", (event) =>
		handler(event.payload.progress),
	);
}

export function onStopRecording(handler: () => void): Promise<UnlistenFn> {
	return listen("recordly://stop-recording", handler);
}

export function onIntroFinished(handler: () => void): Promise<UnlistenFn> {
	return listen("recordly://intro-finished", handler);
}

export function onRecordingOwnerLost(handler: () => void): Promise<UnlistenFn> {
	return listen("recordly://recording-owner-lost", handler);
}

export function onSelectedSource(
	handler: (event: { payload: SourceSelection | null }) => void,
): Promise<UnlistenFn> {
	return listen<SourceSelection | null>("recordly://selected-source", handler);
}

export function onRecordingFinished(
	handler: (event: { payload: RecordingFinished }) => void,
): Promise<UnlistenFn> {
	return listen<RecordingFinished>("recordly://recording-finished", handler);
}

export function onCaptureArea(
	handler: (event: { payload: CaptureArea }) => void,
): Promise<UnlistenFn> {
	return listen<CaptureArea>("recordly://capture-area", handler);
}

export function onCountdownCancelled(handler: () => void): Promise<UnlistenFn> {
	return listen("recordly://countdown-cancelled", handler);
}
