import { invoke } from "@tauri-apps/api/core";

export interface CoreInfo {
	version: string;
	capture: boolean;
	audio: boolean;
	cursor: boolean;
	export: boolean;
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
