<script lang="ts">
	import { onMount } from "svelte";
	import { convertFileSrc } from "@tauri-apps/api/core";
	import { getCurrentWindow } from "@tauri-apps/api/window";
	import { open, save } from "@tauri-apps/plugin-dialog";
	import cursorArrow from "../assets/cursors/windows11/arrow__31-22.svg";
	import cursorCrosshair from "../assets/cursors/windows11/cross__50-50.svg";
	import cursorGrab from "../assets/cursors/windows11/grab__50-50.svg";
	import cursorPointer from "../assets/cursors/windows11/pointer__54-35.svg";
	import cursorText from "../assets/cursors/windows11/text__50-50.svg";
	import editorDarkPreview from "../assets/appearance/editor-dark.png";
	import editorLightPreview from "../assets/appearance/editor-light.png";
	import mark from "../assets/brand/recordly-mark.svg";
	import Icon from "../lib/Icon.svelte";
	import { listInputDevices, type InputDevice } from "../lib/devices";
	import { applyTheme, settings, updateSettings } from "../lib/settings.svelte";
	import { WEBCAM_SHAPES, webcamClipPath, type WebcamShape } from "../lib/webcam";
	import {
		cancelExport,
		cleanupLibrary,
		deleteRecording,
		exportCaptions,
		exportRecording,
		getDesktopWallpaper,
		getLaunchAtLogin,
		importRecording,
		importWallpaper,
		importWebcam,
		isTauri,
		libraryHealth,
		listAudioInputs,
		listBundledWallpapers,
		listRecordings,
		loadProject,
		onExportProgress,
		recordingsDirectory,
		resourceDirectory,
		revealRecording,
		saveProject,
		setLaunchAtLogin,
		setRecordingsDirectory,
		showWindow,
		type BundledWallpaper,
		type LibraryHealth,
		type RecordingEntry,
	} from "../lib/bridge";
	type Tool = "scene" | "zoom" | "annotations" | "cursor" | "webcam" | "captions";
	type AnnotationKind = "text" | "image" | "arrow" | "blur";
	type Align = "left" | "center" | "right";

	interface Annotation {
		id: string;
		kind: AnnotationKind;
		start: number;
		end: number;
		text: string;
		src?: string;
		x: number;
		y: number;
		w: number;
		h: number;
		size: number;
		color: string;
		background: string;
		bold: boolean;
		italic: boolean;
		underline: boolean;
		align: Align;
	}
	interface Caption {
		id: string;
		start: number;
		end: number;
		text: string;
	}
	interface ZoomRegion {
		id: string;
		start: number;
		end: number;
		scale: number;
		x: number;
		y: number;
	}
	interface SceneState {
		wallpaper: string | null;
		padding: number;
		radius: number;
		shadow: number;
		blur: number;
		removeBackground: boolean;
	}
	interface CursorState {
		show: boolean;
		style: string;
		size: number;
		clickEffect: string;
		scaleOnClick: boolean;
		hideWhenIdle: boolean;
	}
	interface FrameState {
		aspect:
			| "auto"
			| "16:9"
			| "9:16"
			| "1:1"
			| "4:3"
			| "3:2"
			| "5:4"
			| "4:5"
			| "3:4"
			| "2:3"
			| "21:9";
		crop: { x: number; y: number; w: number; h: number };
	}
	interface WebcamState {
		enabled: boolean;
		size: number;
		x: number;
		y: number;
		mirror: boolean;
		radius: number;
		shape: WebcamShape;
		previewFrame: "standard" | "soft-blur";
		reactToZoom: boolean;
	}
	interface CaptionStyle {
		size: number;
		color: string;
		background: string;
	}
	interface ProjectState {
		version: number;
		trimStart: number;
		trimEnd: number;
		splits: number[];
		scene: SceneState;
		cursor: CursorState;
		frame: FrameState;
		webcam: WebcamState;
		captionStyle: CaptionStyle;
		zooms: ZoomRegion[];
		annotations: Annotation[];
		captions: Caption[];
		volume: number;
		muted: boolean;
		speed: number;
		fadeIn: number;
		fadeOut: number;
	}
	interface CursorSample {
		t: number;
		x: number;
		y: number;
		buttons: number;
	}
	interface CursorTrack {
		width: number;
		height: number;
		samples: CursorSample[];
	}

	const tauriWindow = (() => {
		if (!isTauri()) return null;
		try {
			return getCurrentWindow();
		} catch {
			return null;
		}
	})();

	const wallpapers = [
		"linear-gradient(135deg, #dbeafe 0%, #a5b4fc 100%)",
		"linear-gradient(135deg, #e0e7ff 0%, #c4b5fd 100%)",
		"linear-gradient(135deg, #f3e8ff 0%, #fbcfe8 100%)",
		"linear-gradient(135deg, #ffe4e6 0%, #fed7aa 100%)",
		"linear-gradient(135deg, #ffedd5 0%, #fde68a 100%)",
		"linear-gradient(135deg, #d1fae5 0%, #a5f3fc 100%)",
		"linear-gradient(135deg, #cffafe 0%, #93c5fd 100%)",
		"linear-gradient(135deg, #e2e8f0 0%, #94a3b8 100%)",
		"linear-gradient(135deg, #64748b 0%, #1e293b 100%)",
		"linear-gradient(135deg, #312e81 0%, #6366f1 100%)",
		"linear-gradient(135deg, #0f172a 0%, #155e75 100%)",
		"linear-gradient(135deg, #134e4a 0%, #5eead4 100%)",
		"linear-gradient(135deg, #7c3aed 0%, #c084fc 100%)",
		"linear-gradient(135deg, #be185d 0%, #fb7185 100%)",
	];
	const wallpaperLabels: Record<string, string> = {
		"golden-gate-day-no-vignette.png": "Golden Gate Day",
		"windows-11-bloom.jpg": "Windows 11 Bloom",
		"tahoe-light.jpg": "Tahoe Light",
		"tahoe-dark.jpg": "Tahoe Dark",
		"macos-hello-black.jpg": "macOS Hello Black",
		"ipad-17-dark.jpg": "iPad 17 Dark",
		"recordly-hero.png": "RecordlyBlue",
		"sequoia-blue.jpg": "Sequoia Blue",
		"sequoia-blue-orange.jpg": "Sequoia Blue Orange",
		"ventura.jpg": "Ventura",
		"sonoma-clouds.jpg": "Sonoma Clouds",
		"sonoma-light.jpg": "Sonoma Light",
		"sonoma-dark.jpg": "Sonoma Dark",
		"glassmorphism-4.jpg": "Glassmorphism 4",
		"energy-19.jpg": "Energy 19",
		"wallpaper3.jpg": "Wallpaper 3",
		"wallpaper4.jpg": "Wallpaper 4",
		"levels.jpg": "Levels",
		"wallpaper10.jpg": "Wallpaper 10",
		"ventura-dark.jpg": "Ventura Dark",
		"sonoma-evening.jpg": "Sonoma Evening",
		"sonoma-horizon.jpg": "Sonoma Horizon",
		"energy-17.jpg": "Energy 17",
		"wispysky.mp4": "Wispy Sky",
	};
	const wallpaperOrder = Object.keys(wallpaperLabels);

	let bundledWallpapers = $state<BundledWallpaper[]>([]);
	const imageWallpapers = $derived(
		bundledWallpapers
			.filter((item) => !item.isVideo)
			.map((item) => ({ name: wallpaperLabels[item.name] ?? item.name, path: item.path }))
			.sort((left, right) => {
				const leftIndex = wallpaperOrder.findIndex((name) => left.name === wallpaperLabels[name]);
				const rightIndex = wallpaperOrder.findIndex((name) => right.name === wallpaperLabels[name]);
				return (
					(leftIndex < 0 ? Number.MAX_SAFE_INTEGER : leftIndex) -
					(rightIndex < 0 ? Number.MAX_SAFE_INTEGER : rightIndex)
				);
			}),
	);
	const videoWallpapers = $derived(
		bundledWallpapers
			.filter((item) => item.isVideo)
			.map((item) => ({ name: wallpaperLabels[item.name] ?? item.name, path: item.path })),
	);

	function isVideoWallpaper(value: string) {
		return /\.(avi|m4v|mkv|mov|mp4|webm)$/i.test(value.split(/[?#]/)[0] ?? value);
	}

	const solidColors = [
		"#FFFFFF",
		"#E2E8F0",
		"#94A3B8",
		"#334155",
		"#000000",
		"#BFDBFE",
		"#C4B5FD",
		"#FBCFE8",
		"#FED7AA",
		"#A7F3D0",
	];
	const cursorStyles = [
		"default",
		"pointer",
		"bold",
		"circle",
		"small",
		"outline",
		"hand",
		"pointerOutline",
	];
	const clickEffects = ["none", "ripple", "dot", "ring", "burst"];
	const captionPresets = [
		{ id: "classic", label: "Classic", style: { size: 24, color: "#ffffff", background: "#000000" } },
		{ id: "bold", label: "Bold", style: { size: 34, color: "#ffffff", background: "#000000" } },
		{ id: "pop", label: "Pop", style: { size: 28, color: "#0a84ff", background: "#ffffff" } },
		{ id: "warm", label: "Warm", style: { size: 26, color: "#ffffff", background: "#7c2d12" } },
	];
	const scenePresets = [
		{ id: "clean", label: "Clean", scene: { padding: 4, radius: 10, shadow: 20, blur: 0 } },
		{ id: "cinematic", label: "Cinematic", scene: { padding: 10, radius: 18, shadow: 60, blur: 28 } },
		{ id: "bold", label: "Bold", scene: { padding: 14, radius: 26, shadow: 90, blur: 8 } },
	];

	let maximized = $state(false);
	let view = $state<"home" | "editor">("home");
	let librarySection = $state<"home" | "raw">("home");
	let folders = $state<Array<{ id: string; name: string; color: string; paths: string[] }>>(loadFolders());
	let activeFolder = $state<string | null>(null);
	let folderDraft = $state<string | null>(null);
	let recordings = $state<RecordingEntry[]>([]);
	let selected = $state<RecordingEntry | null>(null);
	let loading = $state(true);
	let error = $state<string | null>(null);
	let search = $state("");
	let filter = $state<"all" | "week" | "month">("all");
	let selectMode = $state(false);
	let selectedPaths = $state<string[]>([]);
	let sort = $state<"edited" | "name" | "size">("edited");
	let menuPath = $state<string | null>(null);

	let video = $state<HTMLVideoElement | null>(null);
	let webcamEl = $state<HTMLVideoElement | null>(null);
	let webcamBoxWidth = $state(200);
	let webcamBoxHeight = $state(112);
	let trackViewport = $state<HTMLDivElement | null>(null);
	let timelineContent = $state<HTMLDivElement | null>(null);
	let trackViewportWidth = $state(900);
	let playing = $state(false);
	let scrubbing = $state(false);
	let scrubFrame = 0;
	let pendingScrubTime = 0;
	let resumeAfterScrub = false;
	let currentTime = $state(0);
	let duration = $state(0);
	let videoWidth = $state(1920);
	let videoHeight = $state(1080);
	let tool = $state<Tool>("scene");
	let settingsOpen = $state(false);
	let settingsSection = $state<"general" | "recording" | "motion" | "shortcuts" | "files" | "advanced">("general");
	let project = $state<ProjectState>(emptyProject());
	let activeAnnotation = $state<string | null>(null);
	let activeCaption = $state<string | null>(null);
	let activeZoom = $state<string | null>(null);
	let undoStack = $state<string[]>([]);
	let redoStack = $state<string[]>([]);
	let saveTimer: ReturnType<typeof setTimeout> | null = null;
	let timelineZoom = $state(1);
	let cursorTrack = $state<CursorTrack | null>(null);
	let drag: {
		kind:
			| "trim-start"
			| "trim-end"
			| "zoom-start"
			| "zoom-end"
			| "annotation"
			| "resize"
			| "webcam";
		id?: string;
		offsetX: number;
		offsetY: number;
	} | null = null;
	let sceneTab = $state<"image" | "video" | "colors">("image");
	let advancedScene = $state(false);
	let cropOpen = $state(false);
	let annotationKind = $state<AnnotationKind>("text");
	let exportOpen = $state(false);
	let exporting = $state(false);
	let exportFormat = $state<"mp4" | "gif">("mp4");
	let exportResolution = $state<"auto" | "hd" | "fhd" | "qhd" | "uhd">("fhd");
	let exportFps = $state(60);
	let exportError = $state<string | null>(null);
	let exportedPath = $state<string | null>(null);
	let exportProgress = $state(0);
	let exportUnlisten: (() => void) | null = null;
	let toast = $state<string | null>(null);
	let keyboardOpen = $state(false);
	let addMenuOpen = $state(false);
	let importing = $state(false);
	let importingWebcam = $state(false);
	let captionExporting = $state<"srt" | "vtt" | null>(null);
	let settingsMics = $state<InputDevice[]>([]);
	let settingsCameras = $state<InputDevice[]>([]);
	let launchAtLogin = $state(false);
	let recordingsDir = $state("");
	let permissions = $state({ screen: true, microphone: true, camera: true });
	let libraryStatus = $state<LibraryHealth | null>(null);
	let libraryCleaning = $state(false);
	let defaultWallpaperPath = $state<string | null>(null);
	let sliderSync: (() => void) | null = null;
	let desktopWallpaper = $state<string | null>(null);

	const scene = $derived(project.scene);
	const activeZh = $derived(project.zooms.find((region) => region.id === activeZoom) ?? null);
	const selectedAnnotation = $derived(
		project.annotations.find((annotation) => annotation.id === activeAnnotation) ?? null,
	);
	const selectedCaption = $derived(
		project.captions.find((caption) => caption.id === activeCaption) ?? null,
	);

	const filteredRecordings = $derived.by(() => {
		const term = search.trim().toLowerCase();
		const now = Date.now();
		let list = recordings.filter((entry) => {
			if (term && !entry.name.toLowerCase().includes(term)) return false;
			if (filter === "week" && now - entry.createdAtMs > 7 * 86400000) return false;
			if (filter === "month" && now - entry.createdAtMs > 30 * 86400000) return false;
			return true;
		});
		if (activeFolder) {
			const folder = folders.find((item) => item.id === activeFolder);
			if (folder) list = list.filter((entry) => folder.paths.includes(entry.path));
		}
		list = [...list].sort((a, b) => {
			if (sort === "name") return a.name.localeCompare(b.name);
			if (sort === "size") return b.sizeBytes - a.sizeBytes;
			return b.createdAtMs - a.createdAtMs;
		});
		return list;
	});

	function aspectRatioValue(aspect: FrameState["aspect"]): number | null {
		if (aspect === "auto") return null;
		const [width, height] = aspect.split(":").map(Number);
		return width && height ? width / height : null;
	}

	const aspectRatio = $derived(
		aspectRatioValue(project.frame.aspect) ??
			(videoHeight ? videoWidth / videoHeight : 16 / 9),
	);
	const trimStartPct = $derived(duration > 0 ? (project.trimStart / duration) * 100 : 0);
	const trimEndPct = $derived(duration > 0 ? (project.trimEnd / duration) * 100 : 100);
	const playheadPct = $derived(duration > 0 ? (currentTime / duration) * 100 : 0);
	const timelineWidth = $derived(
		Math.max(trackViewportWidth, duration * 70 * timelineZoom),
	);
	const visibleAnnotations = $derived(
		project.annotations.filter(
			(annotation) => currentTime >= annotation.start && currentTime <= annotation.end,
		),
	);
	const visibleCaption = $derived(
		project.captions.find(
			(caption) => currentTime >= caption.start && currentTime <= caption.end,
		) ?? null,
	);
	const activeZoomRegion = $derived(
		project.zooms.find((region) => currentTime >= region.start && currentTime <= region.end) ??
			null,
	);

	function easeInOut(value: number) {
		const clamped = Math.max(0, Math.min(1, value));
		return clamped < 0.5 ? 2 * clamped * clamped : 1 - (-2 * clamped + 2) ** 2 / 2;
	}

	/** Eased zoom state so regions move like a camera instead of cutting. */
	const zoomView = $derived.by(() => {
		const region = activeZoomRegion;
		if (!region) return null;
		const duration = Math.max(0.001, region.end - region.start);
		const ramp = settings.animatedZoom ? Math.min(0.45, duration / 2) : 0;
		const entry = ramp > 0 ? Math.min(1, (currentTime - region.start) / ramp) : 1;
		const exit = ramp > 0 ? Math.min(1, (region.end - currentTime) / ramp) : 1;
		const progress = easeInOut(Math.min(entry, exit));
		return {
			scale: 1 + (Math.max(1, region.scale) - 1) * progress,
			x: region.x,
			y: region.y,
			progress,
		};
	});
	const cursorPosition = $derived(cursorSampleAt(currentTime));
	const cursorIdle = $derived(isCursorIdle(currentTime));
	const cursorVisible = $derived(
		project.cursor.show && (!project.cursor.hideWhenIdle || !cursorIdle),
	);
	const clicks = $derived(
		cursorTrack?.samples.filter(
			(sample) =>
				(sample.buttons & 1) !== 0 &&
				Math.abs(sample.t / 1000 - currentTime) < 0.22,
		) ?? [],
	);
	const ticks = $derived(buildTicks());

	function emptyScene(): SceneState {
		return {
			wallpaper: null,
			padding: 6,
			radius: 22,
			shadow: 40,
			blur: 0,
			removeBackground: false,
		};
	}
	function emptyCursor(): CursorState {
		return {
			show: true,
			style: "default",
			size: 5,
			clickEffect: "ripple",
			scaleOnClick: true,
			hideWhenIdle: false,
		};
	}
	function emptyProject(end = 0): ProjectState {
		return {
			version: 3,
			trimStart: 0,
			trimEnd: end,
			splits: [],
			scene: emptyScene(),
			cursor: emptyCursor(),
			frame: { aspect: "auto", crop: { x: 0, y: 0, w: 1, h: 1 } },
			webcam: {
				enabled: false,
				size: 24,
				x: 0.78,
				y: 0.79,
				mirror: true,
				radius: 69,
				shape: "squircle",
				previewFrame: "soft-blur",
				reactToZoom: true,
			},
			captionStyle: { size: 24, color: "#ffffff", background: "#000000" },
			zooms: [],
			annotations: [],
			captions: [],
			volume: 100,
			muted: false,
			speed: 1,
			fadeIn: 0,
			fadeOut: 0,
		};
	}

	function normalizeProject(raw: unknown, end: number): ProjectState {
		const base = emptyProject(end);
		if (!raw || typeof raw !== "object") return base;
		const value = raw as Partial<ProjectState> & { overlays?: unknown };
		const next: ProjectState = {
			...base,
			...value,
			scene: { ...base.scene, ...(value.scene ?? {}) },
			cursor: { ...base.cursor, ...(value.cursor ?? {}) },
			frame: {
				...base.frame,
				...(value.frame ?? {}),
				crop: { ...base.frame.crop, ...(value.frame?.crop ?? {}) },
			},
			webcam: { ...base.webcam, ...(value.webcam ?? {}) },
			captionStyle: { ...base.captionStyle, ...(value.captionStyle ?? {}) },
			zooms: Array.isArray(value.zooms) ? value.zooms : [],
			annotations: Array.isArray(value.annotations) ? value.annotations : [],
			captions: Array.isArray(value.captions) ? value.captions : [],
			splits: Array.isArray(value.splits) ? value.splits : [],
		};
		// Migrate the first editor shell, which stored both kinds as overlays.
		if (Array.isArray(value.overlays)) {
			for (const overlay of value.overlays as Array<Record<string, unknown>>) {
				const cropped = {
					id: String(overlay.id ?? crypto.randomUUID()),
					start: Number(overlay.start ?? 0),
					end: Number(overlay.end ?? end),
					text: String(overlay.text ?? ""),
					x: Number(overlay.x ?? 0.5),
					y: Number(overlay.y ?? 0.5),
					size: Number(overlay.size ?? 32),
					color: String(overlay.color ?? "#ffffff"),
				};
				if (overlay.kind === "caption") {
					next.captions.push({
						id: cropped.id,
						start: cropped.start,
						end: cropped.end,
						text: cropped.text,
					});
				} else {
					next.annotations.push({
						...cropped,
						kind: "text",
						w: 0.4,
						h: 0.16,
						background: "#00000000",
						bold: false,
						italic: false,
						underline: false,
						align: "center",
					});
				}
			}
		}
		return next;
	}

	onMount(() => {
		if (tauriWindow) {
			void tauriWindow
				.isMaximized()
				.then((value) => {
					maximized = value;
				})
				.catch(() => undefined);
		}
		void refresh();
		void loadWallpapers();
		void loadSettingsDevices();
		void refreshLibraryHealth();
		refreshPermissions();
		if (isTauri()) {
			void recordingsDirectory()
				.then((value) => {
					recordingsDir = value;
				})
				.catch(() => undefined);
			void onExportProgress((progress) => {
				exportProgress = progress;
			}).then((unlisten) => {
				exportUnlisten = unlisten;
			});
		}
		const syncSliderFill = (input: HTMLInputElement) => {
			const min = Number(input.min || 0);
			const max = Number(input.max || 100);
			const value = Number(input.value || 0);
			const pct = max > min ? ((value - min) / (max - min)) * 100 : 0;
			input.style.setProperty("--fill", `${Math.max(0, Math.min(100, pct))}%`);
		};
		const syncAllSliders = () => {
			for (const input of document.querySelectorAll<HTMLInputElement>('input[type="range"]')) {
				syncSliderFill(input);
			}
		};
		const onSliderInput = (event: Event) => {
			if (event.target instanceof HTMLInputElement && event.target.type === "range") {
				syncSliderFill(event.target);
			}
		};
		document.addEventListener("input", onSliderInput);
		queueMicrotask(syncAllSliders);
		sliderSync = syncAllSliders;

		const move = (event: PointerEvent) => updateDrag(event);
		const up = () => finishDrag();
		const key = (event: KeyboardEvent) => handleShortcut(event);
		window.addEventListener("pointermove", move);
		window.addEventListener("pointerup", up);
		window.addEventListener("keydown", key);
		const observer = new ResizeObserver(() => {
			trackViewportWidth = trackViewport?.clientWidth ?? 900;
		});
		if (trackViewport) observer.observe(trackViewport);
		return () => {
			document.removeEventListener("input", onSliderInput);
			sliderSync = null;
			window.removeEventListener("pointermove", move);
			window.removeEventListener("pointerup", up);
			window.removeEventListener("keydown", key);
			observer.disconnect();
			exportUnlisten?.();
			if (saveTimer) clearTimeout(saveTimer);
		};
	});

	$effect(() => {
		// Keep every slider fill in sync when panels, tabs or modals change.
		void tool;
		void sceneTab;
		void settingsSection;
		void settingsOpen;
		void activeZoom;
		void selected;
		queueMicrotask(() => sliderSync?.());
	});

	async function refresh() {
		loading = true;
		error = null;
		try {
			recordings = isTauri() ? await listRecordings() : [];
		} catch (cause) {
			error = cause instanceof Error ? cause.message : String(cause);
		} finally {
			loading = false;
		}
	}

	async function loadWallpapers() {
		try {
			bundledWallpapers = isTauri() ? await listBundledWallpapers() : [];
		} catch {
			bundledWallpapers = [];
		}
		if (bundledWallpapers.length === 0 && isTauri()) {
			const root = await resourceDirectory().catch(() => null);
			if (root) {
				const base = `${root}\\wallpapers\\`;
				bundledWallpapers = Object.keys(wallpaperLabels).map((name) => ({
					name,
					path: `${base}${name}`,
					isVideo: isVideoWallpaper(name),
				}));
			}
		}
		defaultWallpaperPath =
			bundledWallpapers.find((item) => item.name.startsWith("tahoe-light"))?.path ?? null;
		desktopWallpaper = isTauri()
			? await getDesktopWallpaper().catch(() => null)
			: null;
	}

	async function loadSettingsDevices() {
		try {
			const [nativeMics, cameras, autostart] = await Promise.all([
				isTauri() ? listAudioInputs().catch(() => []) : Promise.resolve([]),
				listInputDevices("videoinput", true).catch(() => []),
				isTauri() ? getLaunchAtLogin().catch(() => false) : Promise.resolve(false),
			]);
			const mics: InputDevice[] =
				nativeMics.length > 0
					? nativeMics.map((device) => ({
							deviceId: device.name,
							label: device.name,
							groupId: "",
						}))
					: await listInputDevices("audioinput", true).catch(() => []);
			settingsMics = mics;
			settingsCameras = cameras;
			launchAtLogin = autostart;
		} catch {
			// Device labels are optional in the settings sheet.
		}
	}

	async function refreshLibraryHealth() {
		if (!isTauri()) return;
		try {
			libraryStatus = await libraryHealth();
		} catch {
			libraryStatus = null;
		}
	}

	async function runLibraryCleanup() {
		if (!isTauri() || libraryCleaning) return;
		libraryCleaning = true;
		try {
			const removed = await cleanupLibrary();
			await refreshLibraryHealth();
			toast = removed === 1 ? "Removed 1 orphaned file" : `Removed ${removed} orphaned files`;
		} catch (cause) {
			toast = cause instanceof Error ? cause.message : String(cause);
		} finally {
			libraryCleaning = false;
		}
	}

	function formatBytes(bytes: number) {
		if (bytes < 1024) return `${bytes} B`;
		if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
		return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
	}

	let settingsReturnFocus: HTMLElement | null = null;

	function openSettings() {
		settingsReturnFocus = document.activeElement as HTMLElement | null;
		settingsOpen = true;
	}

	function closeSettings() {
		settingsOpen = false;
		const target = settingsReturnFocus;
		settingsReturnFocus = null;
		queueMicrotask(() => target?.focus?.());
	}

	function chooseTheme(theme: "system" | "dark" | "light") {
		updateSettings({ theme });
		applyTheme();
	}

	function refreshPermissions() {
		void Promise.all([
			navigator.mediaDevices?.enumerateDevices?.() ?? Promise.resolve([]),
		])
			.then(([devices]) => {
				permissions = {
					screen: true,
					microphone: devices.some((device) => device.kind === "audioinput"),
					camera: devices.some((device) => device.kind === "videoinput"),
				};
			})
			.catch(() => undefined);
	}

	async function openRecordingsFolder() {
		if (!recordingsDir || !isTauri()) return;
		try {
			await revealRecording(`${recordingsDir}\\`);
		} catch {
			// Explorer can refuse a bare directory; the path stays visible above.
		}
	}

	async function changeRecordingsFolder() {
		const folder = await open({ directory: true, multiple: false }).catch(() => null);
		if (!folder) return;
		try {
			recordingsDir = await setRecordingsDirectory(folder as string);
			await refresh();
			toast = "Recordings folder updated";
		} catch (cause) {
			toast = cause instanceof Error ? cause.message : String(cause);
		}
	}

	async function toggleTaskbar(hidden: boolean) {
		updateSettings({ hideFromTaskbar: hidden });
		if (tauriWindow) await tauriWindow.setSkipTaskbar(hidden).catch(() => undefined);
	}

	function toggleLaunchAtLogin(enabled: boolean) {
		launchAtLogin = enabled;
		updateSettings({ launchAtLogin: enabled });
		if (isTauri()) {
			void setLaunchAtLogin(enabled)
				.then((value) => {
					launchAtLogin = value;
					updateSettings({ launchAtLogin: value });
				})
				.catch(() => {
					launchAtLogin = false;
					updateSettings({ launchAtLogin: false });
				});
		}
	}

	function assetUrl(path: string) {
		return isTauri() ? convertFileSrc(path) : path;
	}

	async function openRecording(entry: RecordingEntry) {
		selected = entry;
		view = "editor";
		currentTime = 0;
		duration = 0;
		videoWidth = 1920;
		videoHeight = 1080;
		playing = false;
		project = emptyProject();
		undoStack = [];
		redoStack = [];
		activeAnnotation = null;
		activeCaption = null;
		activeZoom = null;
		exportOpen = false;
		exportError = null;
		exportedPath = null;
		tool = "scene";
		settingsOpen = false;
		cursorTrack = null;
		if (entry.cursor) await loadCursor(entry);
		let restored = false;
		try {
			const saved = isTauri() ? await loadProject(entry.path) : null;
			if (saved) {
				project = normalizeProject(saved, duration);
				restored = true;
			}
		} catch {
			// Keep the default project when the sidecar is unreadable.
		}
		if (!restored && defaultWallpaperPath) {
			project = { ...project, scene: { ...project.scene, wallpaper: defaultWallpaperPath } };
		}
		if (!restored && settings.autoZoom) {
			const autoZooms = buildAutoZoomRegions();
			if (autoZooms.length > 0) {
				project = { ...project, zooms: autoZooms };
				activeZoom = autoZooms[0]?.id ?? null;
				scheduleSave();
			}
		}
		if (entry.webcam) {
			project = { ...project, webcam: { ...project.webcam, enabled: true } };
		}
	}

	async function loadCursor(entry: RecordingEntry) {
		if (!entry.cursor) return;
		try {
			const response = await fetch(assetUrl(entry.cursor));
			if (!response.ok) return;
			const data = (await response.json()) as CursorTrack;
			if (Array.isArray(data.samples)) cursorTrack = data;
		} catch {
			cursorTrack = null;
		}
	}

	function cursorSampleAt(time: number): CursorSample | null {
		const samples = cursorTrack?.samples;
		if (!samples?.length) return null;
		const target = Math.max(0, time * 1000);
		let low = 0;
		let high = samples.length - 1;
		while (low < high) {
			const mid = (low + high) >> 1;
			if (samples[mid].t < target) low = mid + 1;
			else high = mid;
		}
		const sample = samples[low];
		if (!settings.cursorSmoothing) return sample;
		const window = samples.slice(Math.max(0, low - 4), low + 1);
		return {
			...sample,
			x: window.reduce((sum, item) => sum + item.x, 0) / window.length,
			y: window.reduce((sum, item) => sum + item.y, 0) / window.length,
		};
	}

	function isCursorIdle(time: number): boolean {
		const samples = cursorTrack?.samples;
		if (!samples?.length) return true;
		const index = samples.findIndex((sample) => sample.t >= time * 1000);
		if (index < 0) return true;
		const current = samples[index];
		for (let offset = 1; offset <= 90; offset += 1) {
			const previous = samples[index - offset];
			if (!previous) return true;
			if (current.t - previous.t > 1600) return true;
			if (Math.abs(previous.x - current.x) + Math.abs(previous.y - current.y) > 0.004) {
				return false;
			}
		}
		return true;
	}

	function handleShortcut(event: KeyboardEvent) {
		const target = event.target as HTMLElement | null;
		if (target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) return;
		if (event.key === "Escape") {
			exportOpen = false;
			settingsOpen = false;
			keyboardOpen = false;
			return;
		}
		if (view !== "editor") return;
		if (event.code === "Space") {
			event.preventDefault();
			togglePlayback();
		} else if (event.key === "Delete" || event.key === "Backspace") {
			removeSelection();
		} else if (event.key === "+" || event.key === "=") {
			timelineZoom = Math.min(8, timelineZoom * 1.25);
		} else if (event.key === "-") {
			timelineZoom = Math.max(1, timelineZoom / 1.25);
		} else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") {
			event.preventDefault();
			if (event.shiftKey) redo();
			else undo();
		} else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "y") {
			event.preventDefault();
			redo();
		} else if (event.key.toLowerCase() === "s" && !event.ctrlKey && !event.metaKey) {
			splitAtPlayhead();
		} else if (event.key === "ArrowLeft") {
			seekTo(currentTime - (event.shiftKey ? 5 : 1 / 60));
		} else if (event.key === "ArrowRight") {
			seekTo(currentTime + (event.shiftKey ? 5 : 1 / 60));
		} else if (event.key === "Home") {
			seekTo(project.trimStart);
		} else if (event.key === "End") {
			seekTo(project.trimEnd);
		}
	}

	function backHome() {
		if (video) video.pause();
		playing = false;
		view = "home";
		settingsOpen = false;
		exportOpen = false;
		void refresh();
	}

	function togglePlayback() {
		if (!video) return;
		if (video.paused) {
			if (video.currentTime < project.trimStart || video.currentTime >= project.trimEnd) {
				video.currentTime = project.trimStart;
			}
			video.playbackRate = project.speed;
			void video.play();
			if (webcamEl && project.webcam.enabled) {
				webcamEl.currentTime = video.currentTime;
				void webcamEl.play().catch(() => undefined);
			}
		} else {
			video.pause();
			webcamEl?.pause();
		}
	}

	function seekTo(time: number) {
		const next = Math.max(project.trimStart, Math.min(project.trimEnd, time));
		if (video) video.currentTime = next;
		if (webcamEl) webcamEl.currentTime = next;
		currentTime = next;
	}

	function scrubTime(event: PointerEvent) {
		if (!timelineContent || duration <= 0) return;
		const rect = timelineContent.getBoundingClientRect();
		pendingScrubTime = Math.max(
			0,
			Math.min(duration, ((event.clientX - rect.left) / Math.max(1, rect.width)) * duration),
		);
		if (scrubFrame) return;
		scrubFrame = requestAnimationFrame(() => {
			scrubFrame = 0;
			seekTo(pendingScrubTime);
		});
	}

	function beginScrub(event: PointerEvent) {
		if (event.button !== 0 || duration <= 0) return;
		event.stopPropagation();
		event.preventDefault();
		scrubbing = true;
		resumeAfterScrub = playing;
		video?.pause();
		webcamEl?.pause();
		(event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId);
		scrubTime(event);
	}

	function moveScrub(event: PointerEvent) {
		if (scrubbing) scrubTime(event);
	}

	function finishScrub(event: PointerEvent) {
		if (!scrubbing) return;
		scrubbing = false;
		if (scrubFrame) {
			cancelAnimationFrame(scrubFrame);
			scrubFrame = 0;
		}
		scrubTime(event);
		if (resumeAfterScrub) {
			resumeAfterScrub = false;
			void video?.play().catch(() => undefined);
			void webcamEl?.play().catch(() => undefined);
		}
	}

	function onTimeUpdate() {
		if (!video) return;
		if (!scrubbing) currentTime = video.currentTime;
		if (!scrubbing && webcamEl && Math.abs(webcamEl.currentTime - currentTime) > 0.35) {
			webcamEl.currentTime = currentTime;
		}
		if (!video.paused && currentTime >= project.trimEnd) {
			video.pause();
			webcamEl?.pause();
			seekTo(project.trimStart);
		}
	}

	function scheduleSave() {
		if (!selected || !isTauri()) return;
		if (saveTimer) clearTimeout(saveTimer);
		saveTimer = setTimeout(() => {
			void saveProject(selected!.path, project).catch(() => undefined);
		}, 450);
	}

	function commit(mutate: (next: ProjectState) => void) {
		const before = JSON.stringify(project);
		const next = JSON.parse(before) as ProjectState;
		mutate(next);
		undoStack = [...undoStack.slice(-60), before];
		redoStack = [];
		project = next;
		scheduleSave();
	}

	function undo() {
		const previous = undoStack.at(-1);
		if (!previous) return;
		redoStack = [...redoStack, JSON.stringify(project)];
		undoStack = undoStack.slice(0, -1);
		project = JSON.parse(previous) as ProjectState;
		scheduleSave();
	}

	function redo() {
		const next = redoStack.at(-1);
		if (!next) return;
		undoStack = [...undoStack, JSON.stringify(project)];
		redoStack = redoStack.slice(0, -1);
		project = JSON.parse(next) as ProjectState;
		scheduleSave();
	}

	function beginTrim(kind: "start" | "end", event: PointerEvent) {
		event.stopPropagation();
		undoStack = [...undoStack.slice(-60), JSON.stringify(project)];
		redoStack = [];
		drag = { kind: kind === "start" ? "trim-start" : "trim-end", offsetX: 0, offsetY: 0 };
	}

	function beginZoomTrim(id: string, edge: "start" | "end", event: PointerEvent) {
		event.stopPropagation();
		event.preventDefault();
		startSnapshot();
		drag = {
			kind: edge === "start" ? "zoom-start" : "zoom-end",
			id,
			offsetX: 0,
			offsetY: 0,
		};
	}

	function beginAnnotationDrag(annotation: Annotation, event: PointerEvent) {
		if (event.button !== 0) return;
		event.stopPropagation();
		activeAnnotation = annotation.id;
		activeCaption = null;
		activeZoom = null;
		drag = {
			kind: "annotation",
			id: annotation.id,
			offsetX: event.clientX,
			offsetY: event.clientY,
		};
		startSnapshot();
	}

	function beginWebcamMove(event: PointerEvent) {
		if (event.button !== 0) return;
		event.stopPropagation();
		drag = { kind: "webcam", offsetX: event.clientX, offsetY: event.clientY };
		startSnapshot();
	}

	function beginResize(annotation: Annotation, event: PointerEvent) {
		event.stopPropagation();
		drag = {
			kind: "resize",
			id: annotation.id,
			offsetX: event.clientX,
			offsetY: event.clientY,
		};
		startSnapshot();
	}

	function startSnapshot() {
		undoStack = [...undoStack.slice(-60), JSON.stringify(project)];
		redoStack = [];
	}

	function snapPoints(): number[] {
		const points = [0, duration, currentTime, project.trimStart, project.trimEnd];
		points.push(...project.splits);
		for (const annotation of project.annotations) points.push(annotation.start, annotation.end);
		for (const caption of project.captions) points.push(caption.start, caption.end);
		for (const zoom of project.zooms) points.push(zoom.start, zoom.end);
		return points;
	}

	function snapTime(time: number, tolerance: number): number {
		let best = time;
		let bestDistance = tolerance;
		for (const point of snapPoints()) {
			const distance = Math.abs(point - time);
			if (distance < bestDistance) {
				best = point;
				bestDistance = distance;
			}
		}
		return best;
	}

	function updateDrag(event: PointerEvent) {
		if (!drag) return;
		if (drag.kind === "zoom-start" || drag.kind === "zoom-end") {
			if (!timelineContent || duration <= 0) return;
			const rect = timelineContent.getBoundingClientRect();
			const raw = Math.max(
				0,
				Math.min(duration, ((event.clientX - rect.left) / Math.max(1, rect.width)) * duration),
			);
			const time = snapTime(raw, (duration / Math.max(1, rect.width)) * 8);
			project = {
				...project,
				zooms: project.zooms.map((region) =>
					region.id === drag?.id
						? drag.kind === "zoom-start"
							? { ...region, start: Math.max(0, Math.min(time, region.end - 0.2)) }
							: { ...region, end: Math.max(time, region.start + 0.2) }
						: region,
				),
			};
			return;
		}
		if (drag.kind === "trim-start" || drag.kind === "trim-end") {
			if (!timelineContent || duration <= 0) return;
			const rect = timelineContent.getBoundingClientRect();
			const raw = Math.max(
				0,
				Math.min(duration, ((event.clientX - rect.left) / Math.max(1, rect.width)) * duration),
			);
			const time = snapTime(raw, (duration / Math.max(1, rect.width)) * 8);
			project = {
				...project,
				trimStart:
					drag.kind === "trim-start"
						? Math.min(time, project.trimEnd - 0.1)
						: project.trimStart,
				trimEnd:
					drag.kind === "trim-end"
						? Math.max(time, project.trimStart + 0.1)
						: project.trimEnd,
			};
			return;
		}
		const canvas = document.querySelector(".preview-canvas");
		const rect = canvas?.getBoundingClientRect();
		if (!rect) return;
		const innerLeft = rect.left + rect.width * (scene.removeBackground ? 0 : scene.padding / 100);
		const innerTop = rect.top + rect.height * (scene.removeBackground ? 0 : scene.padding / 100);
		const innerWidth = rect.width * (scene.removeBackground ? 1 : 1 - (scene.padding * 2) / 100);
		const innerHeight =
			rect.height * (scene.removeBackground ? 1 : 1 - (scene.padding * 2) / 100);
		if (drag.kind === "webcam") {
			const x = (event.clientX - innerLeft) / Math.max(1, innerWidth);
			const y = (event.clientY - innerTop) / Math.max(1, innerHeight);
			project = {
				...project,
				webcam: {
					...project.webcam,
					x: Math.max(0.05, Math.min(0.95, x)),
					y: Math.max(0.05, Math.min(0.95, y)),
				},
			};
			return;
		}
		const annotation = project.annotations.find((item) => item.id === drag?.id);
		if (!annotation) return;
		if (drag.kind === "annotation") {
			drag.offsetX = event.clientX;
			drag.offsetY = event.clientY;
			const x = (event.clientX - innerLeft) / Math.max(1, innerWidth);
			const y = (event.clientY - innerTop) / Math.max(1, innerHeight);
			annotation.x = Math.max(0, Math.min(1, x));
			annotation.y = Math.max(0, Math.min(1, y));
			project = { ...project, annotations: [...project.annotations] };
		} else if (drag.kind === "resize") {
			const dx = (event.clientX - drag.offsetX) / Math.max(1, innerWidth);
			const dy = (event.clientY - drag.offsetY) / Math.max(1, innerHeight);
			drag.offsetX = event.clientX;
			drag.offsetY = event.clientY;
			annotation.w = Math.max(0.1, Math.min(0.95, annotation.w + dx));
			annotation.h = Math.max(0.06, Math.min(0.8, annotation.h + dy));
			project = { ...project, annotations: [...project.annotations] };
		}
	}

	function finishDrag() {
		if (!drag) return;
		drag = null;
		scheduleSave();
	}

	function seekFromTrack(event: MouseEvent) {
		if (!timelineContent || duration <= 0) return;
		const rect = timelineContent.getBoundingClientRect();
		const time = Math.max(
			0,
			Math.min(duration, ((event.clientX - rect.left) / Math.max(1, rect.width)) * duration),
		);
		seekTo(time);
	}

	function splitAtPlayhead() {
		if (currentTime <= project.trimStart + 0.05 || currentTime >= project.trimEnd - 0.05) return;
		commit((next) => {
			if (!next.splits.some((split) => Math.abs(split - currentTime) < 0.05)) {
				next.splits = [...next.splits, currentTime].sort((a, b) => a - b);
			}
		});
	}

	function removeSelection() {
		if (selectedAnnotation) {
			const id = selectedAnnotation.id;
			commit((next) => {
				next.annotations = next.annotations.filter((annotation) => annotation.id !== id);
			});
			activeAnnotation = null;
		} else if (selectedCaption) {
			const id = selectedCaption.id;
			commit((next) => {
				next.captions = next.captions.filter((caption) => caption.id !== id);
			});
			activeCaption = null;
		} else if (activeZh) {
			const id = activeZh.id;
			commit((next) => {
				next.zooms = next.zooms.filter((region) => region.id !== id);
			});
			activeZoom = null;
		} else if (project.splits.length > 0) {
			commit((next) => {
				next.splits = next.splits.filter(
					(split) => Math.abs(split - currentTime) >= 0.1,
				);
			});
		}
	}

	async function addAnnotation(kind: AnnotationKind = annotationKind) {
		let src: string | undefined;
		if (kind === "image") {
			const file = await open({
				multiple: false,
				directory: false,
				filters: [{ name: "Annotation image", extensions: ["png", "jpg", "jpeg", "webp", "gif"] }],
			}).catch(() => null);
			if (!file) return;
			try {
				src = `file:${await importWallpaper(file as string)}`;
			} catch (cause) {
				toast = cause instanceof Error ? cause.message : String(cause);
				return;
			}
		}
		const start = Math.max(project.trimStart, Math.min(currentTime, project.trimEnd - 0.4));
		const annotation: Annotation = {
			id: crypto.randomUUID(),
			kind,
			start,
			end: Math.min(project.trimEnd, start + 3),
			text: kind === "text" ? "Enter text…" : kind === "image" ? "Image" : "",
			src,
			x: 0.5,
			y: kind === "arrow" ? 0.5 : 0.4,
			w: kind === "arrow" ? 0.3 : 0.4,
			h: kind === "arrow" ? 0.1 : 0.16,
			size: 32,
			color: "#ffffff",
			background: "#00000000",
			bold: false,
			italic: false,
			underline: false,
			align: "center",
		};
		commit((next) => {
			next.annotations = [...next.annotations, annotation];
		});
		activeAnnotation = annotation.id;
		activeCaption = null;
		activeZoom = null;
		tool = "annotations";
	}

	function updateAnnotation(id: string, patch: Partial<Annotation>) {
		commit((next) => {
			next.annotations = next.annotations.map((annotation) =>
				annotation.id === id ? { ...annotation, ...patch } : annotation,
			);
		});
	}

	function addCaption() {
		const start = Math.max(project.trimStart, Math.min(currentTime, project.trimEnd - 0.4));
		const caption: Caption = {
			id: crypto.randomUUID(),
			start,
			end: Math.min(project.trimEnd, start + 2.5),
			text: "New caption",
		};
		commit((next) => {
			next.captions = [...next.captions, caption];
		});
		activeCaption = caption.id;
		activeAnnotation = null;
		activeZoom = null;
		tool = "captions";
	}

	function updateCaption(id: string, patch: Partial<Caption>) {
		commit((next) => {
			next.captions = next.captions.map((caption) =>
				caption.id === id ? { ...caption, ...patch } : caption,
			);
		});
	}

	function addZoom() {
		const start = Math.max(project.trimStart, Math.min(currentTime, project.trimEnd - 0.5));
		const region: ZoomRegion = {
			id: crypto.randomUUID(),
			start,
			end: Math.min(project.trimEnd, start + 2.5),
			scale: 1.4,
			x: 0.5,
			y: 0.5,
		};
		commit((next) => {
			next.zooms = [...next.zooms, region];
		});
		activeZoom = region.id;
		activeAnnotation = null;
		activeCaption = null;
		tool = "zoom";
	}

	function buildAutoZoomRegions(): ZoomRegion[] {
		const samples = cursorTrack?.samples;
		if (!samples?.length) return [];
		const lower = project.trimEnd > project.trimStart ? project.trimStart : 0;
		const upper =
			project.trimEnd > project.trimStart ? project.trimEnd : Number.POSITIVE_INFINITY;
		const regions: ZoomRegion[] = [];
		let pressed = false;
		for (const sample of samples) {
			const down = (sample.buttons & 1) !== 0;
			if (down && !pressed) {
				const time = sample.t / 1000;
				if (time >= lower && time <= upper) {
					regions.push({
						id: crypto.randomUUID(),
						start: Math.max(lower, time - 0.35),
						end: Math.min(upper, time + 1.6),
						scale: 1.35,
						x: sample.x,
						y: sample.y,
					});
				}
			}
			pressed = down;
		}
		regions.sort((a, b) => a.start - b.start);
		const merged: ZoomRegion[] = [];
		for (const region of regions) {
			const previous = merged.at(-1);
			if (previous && settings.connectZooms && region.start <= previous.end + 0.2) {
				previous.end = Math.max(previous.end, region.end);
			} else {
				merged.push(region);
			}
		}
		return merged;
	}

	function autoZoomFromClicks() {
		if (!settings.autoZoom) {
			toast = "Automatic zooms are turned off in Settings";
			return;
		}
		if (!cursorTrack?.samples.length) {
			toast = "No cursor telemetry for this recording";
			return;
		}
		const merged = buildAutoZoomRegions();
		if (merged.length === 0) {
			toast = "No clicks found to zoom into";
			return;
		}
		commit((next) => {
			next.zooms = [...next.zooms, ...merged];
		});
		activeZoom = merged[0]?.id ?? null;
		toast = `Added ${merged.length} zoom ${merged.length === 1 ? "region" : "regions"}`;
	}

	function updateZoom(id: string, patch: Partial<ZoomRegion>) {
		commit((next) => {
			next.zooms = next.zooms.map((region) =>
				region.id === id ? { ...region, ...patch } : region,
			);
		});
	}

	function setScene(patch: Partial<SceneState>) {
		commit((next) => {
			next.scene = { ...next.scene, ...patch };
		});
	}

	function setCursor(patch: Partial<CursorState>) {
		commit((next) => {
			next.cursor = { ...next.cursor, ...patch };
		});
	}

	async function uploadWebcam() {
		if (!selected || importingWebcam) return;
		const file = await open({
			multiple: false,
			directory: false,
			filters: [{ name: "Webcam video", extensions: ["webm", "mp4", "mov", "m4v"] }],
		}).catch(() => null);
		if (!file) return;
		importingWebcam = true;
		try {
			const path = await importWebcam(selected.path, file as string);
			selected = { ...selected, webcam: path };
			project = { ...project, webcam: { ...project.webcam, enabled: true } };
			scheduleSave();
			toast = "Webcam footage added";
		} catch (cause) {
			toast = cause instanceof Error ? cause.message : String(cause);
		} finally {
			importingWebcam = false;
		}
	}

	function setWebcam(patch: Partial<WebcamState>) {
		commit((next) => {
			next.webcam = { ...next.webcam, ...patch };
		});
		if (patch.shape) updateSettings({ webcamShape: patch.shape });
		if (patch.radius !== undefined) updateSettings({ webcamRoundness: patch.radius });
	}

	function setSpeed(value: number) {
		commit((next) => {
			next.speed = value;
		});
		if (video) video.playbackRate = value;
	}

	function setVolume(value: number) {
		commit((next) => {
			next.volume = value;
			next.muted = value === 0 ? true : next.muted;
		});
		if (video) {
			video.volume = value / 100;
			video.muted = project.muted;
		}
	}

	function toggleMute() {
		commit((next) => {
			next.muted = !next.muted;
		});
		if (video) video.muted = project.muted;
	}

	function buildTicks() {
		if (duration <= 0) return [];
		const target = Math.max(5, Math.min(24, Math.floor(timelineWidth / 110)));
		const raw = duration / target;
		const steps = [0.25, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600];
		const step = steps.find((candidate) => candidate >= raw) ?? 600;
		const values: number[] = [];
		for (let time = 0; time <= duration + step / 2; time += step) {
			values.push(Number(time.toFixed(3)));
		}
		return values;
	}

	function formatTime(seconds: number, tenths = false) {
		if (!Number.isFinite(seconds)) return "0:00";
		const whole = Math.max(0, tenths ? seconds : Math.floor(seconds));
		const minutes = Math.floor(whole / 60);
		const secs = Math.floor(whole % 60);
		const fraction = tenths ? `.${Math.floor((whole % 1) * 10)}` : "";
		return `${minutes}:${String(secs).padStart(2, "0")}${fraction}`;
	}

	function formatDate(ms: number) {
		if (!ms) return "";
		return new Date(ms).toLocaleDateString(undefined, {
			month: "short",
			day: "numeric",
			year: "numeric",
		});
	}

	function formatSize(bytes: number) {
		return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
	}

	async function remove(entry: RecordingEntry) {
		if (!confirm(`Delete ${entry.name}?`)) return;
		try {
			await deleteRecording(entry.path);
			recordings = recordings.filter((item) => item.path !== entry.path);
			toast = "Recording deleted";
		} catch (cause) {
			error = cause instanceof Error ? cause.message : String(cause);
		}
	}

	async function removeSelected() {
		if (selectedPaths.length === 0) return;
		if (!confirm(`Delete ${selectedPaths.length} recording(s)?`)) return;
		for (const path of selectedPaths) {
			await deleteRecording(path).catch(() => undefined);
		}
		selectedPaths = [];
		selectMode = false;
		await refresh();
	}

	function toggleSelected(path: string) {
		selectedPaths = selectedPaths.includes(path)
			? selectedPaths.filter((item) => item !== path)
			: [...selectedPaths, path];
	}

	function loadFolders() {
		try {
			const raw = localStorage.getItem("recordly.folders");
			if (!raw) return [];
			const parsed = JSON.parse(raw);
			return Array.isArray(parsed)
				? parsed.filter(
						(folder) =>
							folder &&
							typeof folder.id === "string" &&
							typeof folder.name === "string" &&
							Array.isArray(folder.paths),
					)
				: [];
		} catch {
			return [];
		}
	}

	function persistFolders(next: typeof folders) {
		folders = next;
		localStorage.setItem("recordly.folders", JSON.stringify(next));
	}

	function createFolder() {
		folderDraft = "Untitled folder";
	}

	function commitFolder() {
		const name = folderDraft?.trim();
		folderDraft = null;
		if (!name) return;
		const colors = ["#759bd2", "#b48ead", "#a3be8c", "#d08770", "#ebcb8b"];
		const folder = {
			id: crypto.randomUUID(),
			name,
			color: colors[folders.length % colors.length],
			paths: [] as string[],
		};
		persistFolders([...folders, folder]);
		activeFolder = folder.id;
		librarySection = "home";
	}

	function removeFolder(id: string) {
		if (!confirm("Delete this folder? Projects stay in the library.")) return;
		persistFolders(folders.filter((folder) => folder.id !== id));
		if (activeFolder === id) activeFolder = null;
	}

	function toggleFolderProject(folderId: string, path: string) {
		persistFolders(
			folders.map((folder) =>
				folder.id === folderId
					? {
							...folder,
							paths: folder.paths.includes(path)
								? folder.paths.filter((item) => item !== path)
								: [...folder.paths, path],
						}
					: folder,
			),
		);
	}

	async function startExport() {
		if (!selected || exporting) return;
		exporting = true;
		exportError = null;
		exportedPath = null;
		exportProgress = 0;
		const extension = exportFormat;
		const suggested = selected.path.replace(/\.mp4$/i, `-edited.${extension}`);
		const chosen = await save({
			defaultPath: suggested,
			filters: [{ name: extension === "gif" ? "GIF image" : "MP4 video", extensions: [extension] }],
		}).catch(() => null);
		if (!chosen) {
			exporting = false;
			return;
		}
		const output = chosen.toLowerCase().endsWith(`.${extension}`)
			? chosen
			: `${chosen}.${extension}`;
		let dimensions: { width?: number; height?: number } =
			exportResolution === "hd"
				? { width: 1280, height: 720 }
				: exportResolution === "fhd"
					? { width: 1920, height: 1080 }
					: exportResolution === "qhd"
						? { width: 2560, height: 1440 }
						: exportResolution === "uhd"
							? { width: 3840, height: 2160 }
							: {};
		const ratio = aspectRatioValue(project.frame.aspect);
		if (ratio) {
			const base = Math.max(dimensions.width ?? 1920, dimensions.height ?? 1080);
			const width = ratio >= 1 ? base : Math.round((base * ratio) / 2) * 2;
			const height = ratio >= 1 ? Math.round(base / ratio / 2) * 2 : base;
			dimensions = { width, height };
		}
		const overlays = [
			...project.annotations
				.filter((annotation) => annotation.kind === "text")
				.map((annotation) => ({
					kind: "annotation",
					start: annotation.start,
					end: annotation.end,
					text: annotation.text,
					x: annotation.x,
					y: annotation.y,
					size: annotation.size,
					color: annotation.color,
				})),
			...project.captions.map((caption) => ({
				kind: "caption",
				start: caption.start,
				end: caption.end,
				text: caption.text,
				x: 0.5,
				y: 0.92,
				size: project.captionStyle.size,
				color: project.captionStyle.color,
				background: project.captionStyle.background,
			})),
		];
		try {
			exportedPath = await exportRecording({
				input: selected.path,
				output,
				trimStart: project.trimStart,
				trimEnd: project.trimEnd,
				format: exportFormat,
				fps: exportFps,
				overlays,
				annotations: project.annotations
					.filter((annotation) => annotation.kind !== "text")
					.map((annotation) => ({
						kind: annotation.kind,
						start: annotation.start,
						end: annotation.end,
						text: annotation.text,
						src: annotation.src ?? null,
						x: annotation.x,
						y: annotation.y,
						w: annotation.w,
						h: annotation.h,
						size: annotation.size,
						color: annotation.color,
					})),
				scene: project.scene,
				cursor:
					project.cursor.show && selected.cursor
						? { path: selected.cursor, ...project.cursor }
						: null,
				zooms: project.zooms.map(({ start, end, scale, x, y }) => ({
					start,
					end,
					scale,
					x,
					y,
				})),
				volume: project.volume / 100,
				muted: project.muted,
				fadeIn: project.fadeIn,
				fadeOut: project.fadeOut,
				crop: project.frame.crop,
				webcam:
					selected.webcam && project.webcam.enabled
						? {
								path: selected.webcam,
								size: project.webcam.size,
								x: project.webcam.x,
								y: project.webcam.y,
								mirror: project.webcam.mirror,
								radius: project.webcam.radius,
								shape: project.webcam.shape,
							}
						: null,
				...dimensions,
			});
			toast = "Export finished";
		} catch (cause) {
			exportError = cause instanceof Error ? cause.message : String(cause);
		} finally {
			exporting = false;
		}
	}

	async function cancelCurrentExport() {
		await cancelExport().catch(() => undefined);
	}

	async function minimize() {
		await tauriWindow?.minimize();
	}
	async function toggleMaximize() {
		if (!tauriWindow) return;
		if (maximized) await tauriWindow.unmaximize();
		else await tauriWindow.maximize();
		maximized = (await tauriWindow.isMaximized()) ?? false;
	}
	async function close() {
		await tauriWindow?.close();
	}

	function recordNew() {
		void showWindow("hud-overlay");
	}

	function resetHudPosition() {
		localStorage.removeItem("recordly.hud.offset");
		toast = "HUD position reset";
	}

	async function importVideo() {
		if (importing) return;
		try {
			const file = await open({
				multiple: false,
				directory: false,
				filters: [{ name: "MP4 video", extensions: ["mp4"] }],
			});
			if (!file) return;
			importing = true;
			const entry = await importRecording(file as string);
			await refresh();
			toast = `Imported ${entry.name}`;
			await openRecording(entry);
		} catch (cause) {
			error = cause instanceof Error ? cause.message : String(cause);
		} finally {
			importing = false;
		}
	}

	async function exportCaptionFile(format: "srt" | "vtt") {
		if (!selected || captionExporting) return;
		captionExporting = format;
		try {
			const path = await exportCaptions(
				selected.path,
				project.captions.map(({ start, end, text }) => ({ start, end, text })),
				format,
			);
			toast = `Captions saved to ${path}`;
		} catch (cause) {
			toast = cause instanceof Error ? cause.message : String(cause);
		} finally {
			captionExporting = null;
		}
	}

	function wallpaperUrl(wallpaper: string) {
		if (wallpaper.startsWith("file:")) return assetUrl(wallpaper.slice(5));
		if (/^[a-zA-Z]:[\\/]/.test(wallpaper) || wallpaper.startsWith("/")) return assetUrl(wallpaper);
		return wallpaper;
	}

	function wallpaperCss() {
		const wallpaper = scene.wallpaper;
		if (!wallpaper || isVideoWallpaper(wallpaper)) return "";
		if (wallpaper.startsWith("file:") || /^[a-zA-Z]:[\\/]/.test(wallpaper)) {
			return `background-image:url("${wallpaperUrl(wallpaper)}");background-size:cover;background-position:center;`;
		}
		return `background:${wallpaper};`;
	}

	function previewStyle() {
		if (scene.removeBackground || !scene.wallpaper) return "";
		return wallpaperCss();
	}

	async function pickWallpaper(kind: "image" | "video" = "image") {
		try {
			const file = await open({
				multiple: false,
				directory: false,
				filters:
					kind === "video"
						? [{ name: "Wallpaper video", extensions: ["webm", "mp4", "mov", "m4v"] }]
						: [{ name: "Wallpaper image", extensions: ["png", "jpg", "jpeg", "webp"] }],
			});
			if (!file) return;
			const path = await importWallpaper(file as string);
			setScene({ wallpaper: `file:${path}` });
			toast = kind === "video" ? "Video wallpaper added" : "Wallpaper added";
		} catch (cause) {
			toast = cause instanceof Error ? cause.message : String(cause);
		}
	}

	function cursorAsset(style: string) {
		if (style === "pointer" || style === "pointerOutline") return cursorPointer;
		if (style === "crosshair") return cursorCrosshair;
		if (style === "text") return cursorText;
		if (style === "hand" || style === "outline") return cursorGrab;
		return cursorArrow;
	}

	function cropStyle() {
		const crop = project.frame.crop;
		return `left:${(-crop.x / crop.w) * 100}%;top:${(-crop.y / crop.h) * 100}%;width:${100 / crop.w}%;height:${100 / crop.h}%;`;
	}

	function cropEdge(kind: "left" | "right" | "top" | "bottom") {
		const crop = project.frame.crop;
		if (kind === "left") return crop.x * 100;
		if (kind === "top") return crop.y * 100;
		if (kind === "right") return (1 - crop.x - crop.w) * 100;
		return (1 - crop.y - crop.h) * 100;
	}

	function setCropEdge(kind: "left" | "right" | "top" | "bottom", percent: number) {
		const value = Math.max(0, Math.min(45, percent)) / 100;
		commit((next) => {
			const crop = { ...next.frame.crop };
			const minimum = 0.15;
			if (kind === "left") {
				const right = crop.x + crop.w;
				crop.x = Math.min(value, right - minimum);
				crop.w = right - crop.x;
			} else if (kind === "right") {
				crop.w = Math.max(minimum, 1 - crop.x - value);
			} else if (kind === "top") {
				const bottom = crop.y + crop.h;
				crop.y = Math.min(value, bottom - minimum);
				crop.h = bottom - crop.y;
			} else {
				crop.h = Math.max(minimum, 1 - crop.y - value);
			}
			next.frame = { ...next.frame, crop };
		});
	}

	function resetCrop() {
		commit((next) => {
			next.frame = { ...next.frame, crop: { x: 0, y: 0, w: 1, h: 1 } };
		});
	}

	function annotationStyle(annotation: Annotation) {
		const background =
			annotation.background && annotation.background !== "#00000000"
				? annotation.background
				: annotation.kind === "text"
					? "transparent"
					: "color-mix(in oklab, var(--accent) 12%, transparent)";
		return `left:${annotation.x * 100}%;top:${annotation.y * 100}%;width:${annotation.w * 100}%;height:${annotation.h * 100}%;color:${annotation.color};background:${background};font-size:${annotation.size}px;text-align:${annotation.align};`;
	}

	function activeCursorStyle() {
		if (!project.cursor.scaleOnClick || clicks.length === 0) return "";
		return "transform:translate(-50%, -50%) scale(0.82);";
	}
</script>

<svelte:head>
	<title>Recordly</title>
</svelte:head>

{#if view === "home"}
	<div class="library-shell">
		<header class="library-titlebar" data-tauri-drag-region>
			<span class="library-title" data-tauri-drag-region>Library</span>
			<div class="window-controls">
				<button class="window-control" type="button" aria-label="Minimize" onclick={minimize}>
					<svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M2 5h6" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" /></svg>
				</button>
				<button class="window-control" type="button" aria-label="Maximize" onclick={toggleMaximize}>
					<svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><rect x="2.2" y="2.2" width="5.6" height="5.6" rx="1" fill="none" stroke="currentColor" stroke-width="1.2" /></svg>
				</button>
				<button class="window-control" type="button" aria-label="Close" data-close="true" onclick={close}>
					<svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="m2.6 2.6 4.8 4.8M7.4 2.6 2.6 7.4" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" /></svg>
				</button>
			</div>
		</header>

		<div class="library-body">
			<aside class="library-sidebar">
				<div class="library-brand">
					<img src={mark} alt="" />
					<span>Recordly</span>
				</div>
				<button class="record-new" type="button" onclick={recordNew}>
					<span class="record-dot"></span>
					Record new
				</button>
				<nav class="library-nav" aria-label="Library">
					<button class:active={librarySection === "home" && !activeFolder} class="nav-item" type="button" onclick={() => { librarySection = "home"; activeFolder = null; }}>
						<Icon name="home" size={17} weight={librarySection === "home" && !activeFolder ? "fill" : "regular"} />
						Home
					</button>
					<button class:active={librarySection === "raw"} class="nav-item" type="button" onclick={() => { librarySection = "raw"; activeFolder = null; }}>
						<svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7.5V18a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7.5M5 7.5 7.5 4h9L19 7.5M5 7.5h14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" /><path d="M9 11h6M9 15h4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" /></svg>
						Raw
					</button>
					<div class="folders">
						<div class="folders-head">
							<span>Folders</span>
							<button class="folder-add" type="button" title="New folder" onclick={createFolder}>+</button>
						</div>
						{#if folders.length === 0}
							<p class="folders-empty">No folders yet</p>
						{:else}
							<div class="folder-list">
								{#each folders as folder (folder.id)}
									<div class:active={activeFolder === folder.id} class="folder-row">
										<button class="folder-open" type="button" onclick={() => { activeFolder = folder.id; librarySection = "home"; }}>
											<svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7.5A1.5 1.5 0 0 1 4.5 6H9l2 2h8.5A1.5 1.5 0 0 1 21 9.5v8A1.5 1.5 0 0 1 19.5 19h-15A1.5 1.5 0 0 1 3 17.5v-10Z" fill={folder.color} stroke="none" /></svg>
											<span>{folder.name}</span>
											<span class="folder-count">{folder.paths.length}</span>
										</button>
										<button class="folder-remove" type="button" title="Delete folder" aria-label={`Delete ${folder.name}`} onclick={() => removeFolder(folder.id)}>×</button>
									</div>
								{/each}
							</div>
						{/if}
					</div>
				</nav>
				<button class="nav-item settings-link" type="button" onclick={openSettings}>
					<svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4Z" fill="none" stroke="currentColor" stroke-width="1.6" /><path d="M19.4 13.5a7.7 7.7 0 0 0 0-3l1.8-1.3-1.6-2.8-2.2.8a7.5 7.5 0 0 0-2.6-1.5L14.4 3h-3.2l-.4 2.7A7.5 7.5 0 0 0 8.2 7l-2.2-.8-1.6 2.8 1.8 1.3a7.7 7.7 0 0 0 0 3l-1.8 1.3 1.6 2.8 2.2-.8a7.5 7.5 0 0 0 2.6 1.5l.4 2.7h3.2l.4-2.7a7.5 7.5 0 0 0 2.6-1.5l2.2.8 1.6-2.8-1.8-1.3Z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" /></svg>
					Settings
				</button>
			</aside>

			<main class="library-main">
				<div class="project-head">
					<div>
						<h1>
							{activeFolder ? folders.find((folder) => folder.id === activeFolder)?.name ?? "Folder" : librarySection === "raw" ? "Original recordings" : "Your projects"}
							<span>{recordings.length} {librarySection === "raw" ? "recordings" : "projects"}</span>
						</h1>
					</div>
				</div>
				<div class="project-toolbar">
					<div class="search-field">
						<svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.4" fill="none" stroke="currentColor" stroke-width="1.6" /><path d="m16 16 4 4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" /></svg>
						<input bind:value={search} placeholder="Search projects…" aria-label="Search projects" />
					</div>
					<button class="toolbar-import" type="button" disabled={importing} onclick={() => void importVideo()}>
						<svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16V4m0 0L7.5 8.5M12 4l4.5 4.5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" /><path d="M4 15v3.5A1.5 1.5 0 0 0 5.5 20h13a1.5 1.5 0 0 0 1.5-1.5V15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" /></svg>
						{importing ? "Importing…" : "Import"}
					</button>
				</div>
				<div class="project-filters">
					<div class="filter-chips">
						<button class:active={filter === "all"} type="button" onclick={() => (filter = "all")}>All</button>
						<button class:active={filter === "week"} type="button" onclick={() => (filter = "week")}>Last 7 days</button>
						<button class:active={filter === "month"} type="button" onclick={() => (filter = "month")}>Last 30 days</button>
						<button class:active={selectMode} type="button" onclick={() => (selectMode = !selectMode)}>
							<svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M5 12h14M5 17h9" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" /></svg>
							Select
						</button>
						{#if selectMode && selectedPaths.length > 0}
							<button class="danger-chip" type="button" onclick={removeSelected}>Delete {selectedPaths.length}</button>
						{/if}
					</div>
					<div class="sort-row">
						<select bind:value={sort} aria-label="Sort projects">
							<option value="edited">Last edited</option>
							<option value="name">Name</option>
							<option value="size">Size</option>
						</select>
					</div>
				</div>

				{#if error}<p class="library-error" role="alert">{error}</p>{/if}
				{#if loading}
					<p class="library-status">Loading projects…</p>
				{:else if filteredRecordings.length === 0}
					<div class="library-empty">
						<div class="empty-icon">
							<svg width="30" height="30" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="3" fill="none" stroke="currentColor" stroke-width="1.5" /><circle cx="9" cy="9.5" r="1.7" fill="none" stroke="currentColor" stroke-width="1.5" /><path d="m4 18 5-5 4 4 3-3 4 4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" /></svg>
						</div>
						<h2>{search ? "No matching projects" : activeFolder ? "This folder is empty" : librarySection === "raw" ? "No raw recordings yet" : "No projects yet"}</h2>
						<p>{search ? "Try a different search or filter." : activeFolder ? "Add projects from the ··· menu, or drop them into this folder." : "Record your first video or import an existing video to start a project."}</p>
						<div class="empty-actions">
							{#if !activeFolder}
								<button class="record-cta" type="button" onclick={recordNew}><span class="record-dot"></span>Record your first video</button>
								<button class="ghost-cta" type="button" disabled={importing} onclick={() => void importVideo()}>Import video</button>
							{/if}
						</div>
					</div>
				{:else}
					<div class="project-grid">
						{#each filteredRecordings as entry (entry.path)}
							<div class:selected={selectedPaths.includes(entry.path)} class="project-card">
								<button class="project-open" type="button" onclick={() => (selectMode ? toggleSelected(entry.path) : void openRecording(entry))}>
									<span class="project-thumb">
										{#if entry.thumbnail}
											<img src={assetUrl(entry.thumbnail)} alt="" />
										{:else}
											<span class="project-thumb-fallback"><Icon name="monitor" size={28} /></span>
										{/if}
										{#if selectMode}
											<span class="select-check" class:checked={selectedPaths.includes(entry.path)}>
												{#if selectedPaths.includes(entry.path)}
													<Icon name="checkCircle" size={18} weight="fill" />
												{/if}
											</span>
										{/if}
									</span>
								</button>
								<div class="project-caption">
									<div class="project-caption-main">
										<button class="project-name" type="button" title={entry.name} onclick={() => (selectMode ? toggleSelected(entry.path) : void openRecording(entry))}>{entry.name}</button>
										<div class="project-meta-row">
											<span class="project-avatar">R</span>
											<span class="project-date">{formatDate(entry.createdAtMs)}</span>
											<span class="project-local">Local only</span>
											<span class="project-size">{formatSize(entry.sizeBytes)}</span>
										</div>
									</div>
									<div class="project-menu-anchor">
										<button class="project-menu" type="button" aria-label={`Options for ${entry.name}`} onclick={(event) => { event.stopPropagation(); menuPath = menuPath === entry.path ? null : entry.path; }}>
											<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.6" fill="currentColor" /><circle cx="12" cy="12" r="1.6" fill="currentColor" /><circle cx="19" cy="12" r="1.6" fill="currentColor" /></svg>
										</button>
										{#if menuPath === entry.path}
											<div class="project-menu-popover">
												<button type="button" onclick={() => { menuPath = null; void openRecording(entry); }}>Open project</button>
												<button type="button" onclick={() => { menuPath = null; revealRecording(entry.path); }}>Reveal in Explorer</button>
												{#if folders.length > 0}
													<p class="menu-label">Folders</p>
													{#each folders as folder (folder.id)}
														<button type="button" onclick={() => toggleFolderProject(folder.id, entry.path)}>
															<span class="menu-folder-dot" style={`background:${folder.color}`}></span>
															{folder.name}
															{#if folder.paths.includes(entry.path)}<span class="menu-check">✓</span>{/if}
														</button>
													{/each}
												{/if}
												<button type="button" onclick={() => { menuPath = null; createFolder(); }}>New folder…</button>
												<button type="button" class="danger" onclick={() => { menuPath = null; void remove(entry); }}>Delete recording</button>
											</div>
										{/if}
									</div>
								</div>
							</div>
						{/each}
					</div>
				{/if}
			</main>
		</div>

		{#if folderDraft !== null}
			<div class="modal-backdrop" role="presentation" tabindex="-1" onclick={() => (folderDraft = null)} onkeydown={(event) => { if (event.key === "Escape") folderDraft = null; }}>
				<div class="folder-dialog" role="dialog" aria-label="New folder" tabindex="-1" onclick={(event) => event.stopPropagation()} onkeydown={(event) => { event.stopPropagation(); if (event.key === "Escape") folderDraft = null; }}>
					<h3>New folder</h3>
					<p>Give the folder a name. Projects can be added from the ··· menu.</p>
					<input bind:value={folderDraft} aria-label="Folder name" maxlength="80" onkeydown={(event) => { if (event.key === "Enter") commitFolder(); }} />
					<div class="folder-dialog-actions">
						<button class="ghost-cta" type="button" onclick={() => (folderDraft = null)}>Cancel</button>
						<button class="record-cta" type="button" onclick={commitFolder}>Create folder</button>
					</div>
				</div>
			</div>
		{/if}

		{#if toast}
			<button class="toast" type="button" onclick={() => (toast = null)}>{toast}</button>
		{/if}
	</div>
{:else if selected}
	<div class="editor-shell">
		<header class="titlebar" data-tauri-drag-region>
			<div class="titlebar-left" data-tauri-drag-region>
				<button class="home-button" type="button" onclick={backHome}>
					<Icon name="home" size={16} weight="fill" />
					Home
				</button>
				<span class="crumb-separator" data-tauri-drag-region>/</span>
				<span class="project-title" data-tauri-drag-region>{selected.name}</span>
			</div>
			<div class="titlebar-actions">
				<button class="icon-action" type="button" title="Undo (Ctrl+Z)" disabled={undoStack.length === 0} onclick={undo}>
					<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 7 4 12l5 5M4 12h10a5 5 0 0 1 0 10h-1" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" /></svg>
				</button>
				<button class="icon-action" type="button" title="Redo (Ctrl+Shift+Z)" disabled={redoStack.length === 0} onclick={redo}>
					<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="m15 7 5 5-5 5M20 12H10a5 5 0 0 0 0 10h1" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" /></svg>
				</button>
				<span class="titlebar-divider"></span>
				<div class="export-anchor">
					<button class="save-to-device" type="button" onclick={() => (exportOpen = !exportOpen)}>
						<svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11m0 0 4-4m-4 4-4-4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" /><path d="M5 18h14" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" /></svg>
						Save to device
					</button>
					{#if exportOpen}
						<div class="export-popover">
							<p class="panel-eyebrow">Format</p>
							<div class="segmented">
								<button class:active={exportFormat === "mp4"} type="button" onclick={() => (exportFormat = "mp4")}>MP4</button>
								<button class:active={exportFormat === "gif"} type="button" onclick={() => (exportFormat = "gif")}>GIF</button>
							</div>
							{#if exportFormat === "mp4"}
								<p class="panel-eyebrow">Resolution</p>
								<div class="resolution-grid">
									{#each [{ id: "hd", label: "HD", detail: "1280 × 720" }, { id: "fhd", label: "FHD", detail: "1920 × 1080" }, { id: "qhd", label: "QHD", detail: "2560 × 1440" }, { id: "uhd", label: "4K", detail: "3840 × 2160" }] as option (option.id)}
										<button class:active={exportResolution === option.id} type="button" onclick={() => (exportResolution = option.id as typeof exportResolution)}>
											<strong>{option.label}</strong>
											<span>{option.detail}</span>
										</button>
									{/each}
								</div>
								<p class="panel-eyebrow">FPS</p>
								<div class="fps-row">
									{#each [24, 30, 60] as fps (fps)}
										<button class:active={exportFps === fps} type="button" onclick={() => (exportFps = fps)}>{fps}</button>
									{/each}
								</div>
							{/if}
							{#if exportError}<p class="export-error" role="alert">{exportError}</p>{/if}
							{#if exportedPath}
								<div class="export-done">
									<span>Saved</span>
									<button type="button" onclick={() => revealRecording(exportedPath!)}>Reveal</button>
								</div>
							{/if}
							{#if exporting}
								<div class="export-progress">
									<div class="export-progress-track"><span style={`width:${Math.round(exportProgress * 100)}%`}></span></div>
									<div class="export-progress-meta"><span>{Math.round(exportProgress * 100)}%</span><button type="button" onclick={() => void cancelCurrentExport()}>Cancel</button></div>
								</div>
							{:else}
								<button class="export-start" type="button" onclick={() => void startExport()}>
									<svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16V4m0 0L7.5 8.5M12 4l4.5 4.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" /><path d="M4 15v3.5A1.5 1.5 0 0 0 5.5 20h13a1.5 1.5 0 0 0 1.5-1.5V15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" /></svg>
									Export Video
								</button>
							{/if}
						</div>
					{/if}
				</div>
				<div class="window-controls editor-window-controls">
					<button class="window-control" type="button" aria-label="Minimize" onclick={minimize}>
						<svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M2 5h6" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" /></svg>
					</button>
					<button class="window-control" type="button" aria-label="Maximize" onclick={toggleMaximize}>
						<svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><rect x="2.2" y="2.2" width="5.6" height="5.6" rx="1" fill="none" stroke="currentColor" stroke-width="1.2" /></svg>
					</button>
					<button class="window-control" type="button" aria-label="Close" data-close="true" onclick={close}>
						<svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="m2.6 2.6 4.8 4.8M7.4 2.6 2.6 7.4" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" /></svg>
					</button>
				</div>
			</div>
		</header>

		<div class="editor-body">
			<nav class="tool-rail" aria-label="Editor tools">
				{#each [{ id: "scene", label: "Scene", icon: "scene" }, { id: "cursor", label: "Cursor", icon: "cursor" }, { id: "webcam", label: "Webcam", icon: "webcam" }, { id: "captions", label: "Captions", icon: "captions" }] as item (item.id)}
					<button class:active={tool === item.id} class="rail-button" type="button" title={item.label} aria-label={item.label} onclick={() => (tool = item.id as Tool)}>
						{#if item.icon === "scene"}
							<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" /></svg>
						{:else if item.icon === "cursor"}
							<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3.5 18 12l-6.2 1.7L14 20l-2.7 1.2-2.1-6.2L5 18.6V3.5Z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" /></svg>
						{:else if item.icon === "webcam"}
							<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="6" width="18" height="13" rx="3.5" fill="none" stroke="currentColor" stroke-width="1.6" /><circle cx="12" cy="12.5" r="3.4" fill="none" stroke="currentColor" stroke-width="1.6" /><circle cx="17.6" cy="9.4" r="1" fill="currentColor" /></svg>
						{:else}
							<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="3" fill="none" stroke="currentColor" stroke-width="1.6" /><path d="M8 10h8M8 14h5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" /></svg>
						{/if}
					</button>
				{/each}
				<span class="rail-spacer"></span>
				<button class="rail-button" type="button" title="Shortcuts" aria-label="Shortcuts" onclick={() => (keyboardOpen = true)}>
					<svg width="19" height="19" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="6" width="18" height="12" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.6" /><path d="M7 10h.01M10 10h.01M13 10h.01M16 10h.01M8 14h8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" /></svg>
				</button>
				<button class="rail-button" type="button" title="Settings" aria-label="Settings" onclick={openSettings}>
					<svg width="19" height="19" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4Z" fill="none" stroke="currentColor" stroke-width="1.6" /><path d="M19.4 13.5a7.7 7.7 0 0 0 0-3l1.8-1.3-1.6-2.8-2.2.8a7.5 7.5 0 0 0-2.6-1.5L14.4 3h-3.2l-.4 2.7A7.5 7.5 0 0 0 8.2 7l-2.2-.8-1.6 2.8 1.8 1.3a7.7 7.7 0 0 0 0 3l-1.8 1.3 1.6 2.8 2.2-.8a7.5 7.5 0 0 0 2.6 1.5l.4 2.7h3.2l.4-2.7a7.5 7.5 0 0 0 2.6-1.5l2.2.8 1.6-2.8-1.8-1.3Z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" /></svg>
				</button>
			</nav>

			<section class="preview-area">
				<div class="preview-toolbar">
					<label class="ratio-control">
						<span>Ratio:</span>
						<select
							value={project.frame.aspect}
							aria-label="Aspect ratio"
							onchange={(event) => commit((next) => { next.frame.aspect = event.currentTarget.value as FrameState["aspect"]; })}
						>
							<option value="auto">Auto</option>
							<option value="16:9">16:9</option>
							<option value="9:16">9:16</option>
							<option value="1:1">1:1</option>
							<option value="4:3">4:3</option>
							<option value="3:2">3:2</option>
							<option value="5:4">5:4</option>
							<option value="4:5">4:5</option>
							<option value="3:4">3:4</option>
							<option value="2:3">2:3</option>
							<option value="21:9">21:9</option>
						</select>
					</label>
					<span class="toolbar-divider"></span>
					<div class="crop-anchor">
						<button class="crop-button" class:active={cropOpen} type="button" onclick={() => (cropOpen = !cropOpen)}>
							<svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3v14h14M3 7h14v14" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" /></svg>
							Crop
						</button>
						{#if cropOpen}
							<div class="crop-popover">
								<div class="crop-head"><span>Crop</span><button type="button" onclick={resetCrop}>Reset</button></div>
								{#each [{ id: "left", label: "Left" }, { id: "right", label: "Right" }, { id: "top", label: "Top" }, { id: "bottom", label: "Bottom" }] as edge (edge.id)}
									<label class="slider-row crop-slider">
										<span>{edge.label} · {Math.round(cropEdge(edge.id as "left" | "right" | "top" | "bottom"))}%</span>
										<input type="range" min="0" max="45" step="1" value={cropEdge(edge.id as "left" | "right" | "top" | "bottom")} oninput={(event) => setCropEdge(edge.id as "left" | "right" | "top" | "bottom", Number(event.currentTarget.value))} />
									</label>
								{/each}
							</div>
						{/if}
					</div>
				</div>

				<div class="preview-center">
					<div
						class="preview-canvas"
						class:no-background={scene.removeBackground}
						style={`--ar:${aspectRatio};${previewStyle()}`}
					>
						{#if !scene.removeBackground && scene.wallpaper && isVideoWallpaper(scene.wallpaper)}
							<video class="scene-wallpaper scene-wallpaper-video" src={wallpaperUrl(scene.wallpaper)} autoplay muted loop playsinline style={`filter:blur(${scene.blur}px);`}></video>
						{:else if !scene.removeBackground && scene.blur > 0}
							<div class="scene-wallpaper" style={`filter:blur(${scene.blur}px);${wallpaperCss()}`}></div>
						{/if}
						<div
							class="scene-content"
							style={`--pad:${scene.removeBackground ? 0 : scene.padding}%;--radius:${scene.radius}px;--shadow:${scene.shadow};transition:transform 90ms linear;${zoomView ? `transform:scale(${zoomView.scale});transform-origin:${zoomView.x * 100}% ${zoomView.y * 100}%;` : ""}`}
						>
							<div class="video-frame">
								<div class="video-crop" style={cropStyle()}>
								<!-- svelte-ignore a11y_media_has_caption -->
								<video
									bind:this={video}
									src={assetUrl(selected.path)}
									playsinline
									preload="metadata"
									style={`border-radius:${scene.removeBackground ? 0 : scene.radius}px;box-shadow:0 ${scene.shadow / 4}px ${scene.shadow}px rgb(0 0 0 / ${0.12 + scene.shadow / 120});`}
									onloadedmetadata={() => {
										duration = video?.duration ?? 0;
										videoWidth = video?.videoWidth || 1920;
										videoHeight = video?.videoHeight || 1080;
										if (project.trimEnd <= 0) project = { ...project, trimEnd: duration };
										if (video) {
											video.volume = project.volume / 100;
											video.muted = project.muted;
										}
									}}
									ontimeupdate={onTimeUpdate}
									onplay={() => (playing = true)}
									onpause={() => (playing = false)}
								></video>

								{#if selected.webcam && project.webcam.enabled}
									<!-- svelte-ignore a11y_media_has_caption -->
									<video
										class="webcam-preview"
										class:soft-blur={project.webcam.previewFrame === "soft-blur"}
										bind:this={webcamEl}
										bind:clientWidth={webcamBoxWidth}
										bind:clientHeight={webcamBoxHeight}
										src={assetUrl(selected.webcam)}
										muted
										playsinline
										preload="auto"
										style={`left:${project.webcam.x * 100}%;top:${project.webcam.y * 100}%;width:${project.webcam.size}%;aspect-ratio:${project.webcam.shape === "rectangle" ? "16 / 9" : "1"};clip-path:${webcamClipPath(project.webcam.radius, webcamBoxWidth, webcamBoxHeight, project.webcam.shape)};transform:translate(-50%,-50%) scale(${zoomView && !project.webcam.reactToZoom ? 1 / zoomView.scale : 1})${project.webcam.mirror ? " scaleX(-1)" : ""};`}
										onpointerdown={beginWebcamMove}
										onloadedmetadata={() => {
											if (webcamEl) webcamEl.currentTime = currentTime;
										}}
									></video>
								{/if}

								{#each visibleAnnotations as annotation (annotation.id)}
									{#if annotation.kind === "text"}
										<button
											type="button"
											class="annotation text-annotation"
											class:active={activeAnnotation === annotation.id}
											style={annotationStyle(annotation)}
											onpointerdown={(event) => beginAnnotationDrag(annotation, event)}
											onclick={(event) => event.stopPropagation()}
										>
											<span
												style={`font-weight:${annotation.bold ? 700 : 500};font-style:${annotation.italic ? "italic" : "normal"};text-decoration:${annotation.underline ? "underline" : "none"};`}
											>{annotation.text}</span>
											{#if activeAnnotation === annotation.id}
												<span class="resize-handle" role="presentation" onpointerdown={(event) => beginResize(annotation, event)}></span>
											{/if}
										</button>
									{:else if annotation.kind === "arrow"}
										<button
											type="button"
											class="annotation arrow-annotation"
											class:active={activeAnnotation === annotation.id}
											style={annotationStyle(annotation)}
											onpointerdown={(event) => beginAnnotationDrag(annotation, event)}
										>
											<svg width="100%" height="100%" viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true">
												<defs><marker id={`head-${annotation.id}`} markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto"><path d="M0 0 8 4 0 8Z" fill={annotation.color} /></marker></defs>
												<path d="M4 34 94 6" fill="none" stroke={annotation.color} stroke-width="4" stroke-linecap="round" marker-end={`url(#head-${annotation.id})`} />
											</svg>
											{#if activeAnnotation === annotation.id}
												<span class="resize-handle" role="presentation" onpointerdown={(event) => beginResize(annotation, event)}></span>
											{/if}
										</button>
									{:else if annotation.kind === "blur"}
										<button
											type="button"
											class="annotation blur-annotation"
											class:active={activeAnnotation === annotation.id}
											style={annotationStyle(annotation)}
											onpointerdown={(event) => beginAnnotationDrag(annotation, event)}
										>
											<span class="blur-label">Blur</span>
											{#if activeAnnotation === annotation.id}
												<span class="resize-handle" role="presentation" onpointerdown={(event) => beginResize(annotation, event)}></span>
											{/if}
										</button>
									{:else}
										<button
											type="button"
											class="annotation image-annotation"
											class:active={activeAnnotation === annotation.id}
											style={annotationStyle(annotation)}
											onpointerdown={(event) => beginAnnotationDrag(annotation, event)}
										>
											{#if annotation.src?.startsWith("file:")}
												<img src={assetUrl(annotation.src.slice(5))} alt={annotation.text} />
											{:else}
												<svg width="30" height="30" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="3" fill="none" stroke="currentColor" stroke-width="1.5" /><circle cx="9" cy="9.5" r="1.6" fill="none" stroke="currentColor" stroke-width="1.4" /><path d="m5 18 5-5 3 3 2-2 4 4" fill="none" stroke="currentColor" stroke-width="1.5" /></svg>
												<span>{annotation.text}</span>
											{/if}
											{#if activeAnnotation === annotation.id}
												<span class="resize-handle" role="presentation" onpointerdown={(event) => beginResize(annotation, event)}></span>
											{/if}
										</button>
									{/if}
								{/each}

								{#if cursorPosition}
									<div
										class="cursor-overlay"
										class:invisible={!cursorVisible}
										style={`left:${cursorPosition.x * 100}%;top:${cursorPosition.y * 100}%;${activeCursorStyle()}`}
									>
										{#if project.cursor.style === "circle" || project.cursor.style === "dot"}
											<span class="cursor-circle" style={`width:${project.cursor.size * 4}px;height:${project.cursor.size * 4}px;`}></span>
										{:else}
											<img src={cursorAsset(project.cursor.style)} width={project.cursor.size * 4} height={project.cursor.size * 4} alt="" />
										{/if}
										{#if project.cursor.clickEffect !== "none" && clicks.length > 0}
											<span class:burst={project.cursor.clickEffect === "burst"} class="click-effect"></span>
										{/if}
									</div>
								{/if}

								{#if visibleCaption}
									<div class="preview-caption" style={`font-size:${project.captionStyle.size}px;color:${project.captionStyle.color};background:${project.captionStyle.background}cc;`}>{visibleCaption.text}</div>
								{/if}
								</div>
							</div>
						</div>
					</div>
				</div>

				<div class="transport">
					<div class="transport-group">
						<div class="add-anchor">
							<button class="transport-button add-button" type="button" aria-expanded={addMenuOpen} onclick={() => (addMenuOpen = !addMenuOpen)}>
								<svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" /></svg>
								Add
							</button>
							{#if addMenuOpen}
								<div class="add-menu">
									{#each [{ id: "text", label: "Text" }, { id: "image", label: "Image" }, { id: "arrow", label: "Arrow" }, { id: "blur", label: "Blur" }, { id: "zoom", label: "Zoom region" }, { id: "caption", label: "Caption" }] as item (item.id)}
										<button
											type="button"
											onclick={() => {
												addMenuOpen = false;
												if (item.id === "zoom") addZoom();
												else if (item.id === "caption") addCaption();
												else void addAnnotation(item.id as AnnotationKind);
											}}
										>{item.label}</button>
									{/each}
								</div>
							{/if}
						</div>
						<button class="transport-button" type="button" title="Timeline zoom" onclick={() => (timelineZoom = timelineZoom > 1 ? 1 : 2)}>
							<svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6" fill="none" stroke="currentColor" stroke-width="1.7" /><path d="m15.5 15.5 4 4M8.5 11h5M11 8.5v5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" /></svg>
						</button>
						<button class="transport-button" type="button" title="Split at playhead (S)" onclick={splitAtPlayhead}>
							<svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true"><circle cx="6" cy="7" r="2.4" fill="none" stroke="currentColor" stroke-width="1.6" /><circle cx="6" cy="17" r="2.4" fill="none" stroke="currentColor" stroke-width="1.6" /><path d="m8 8.5 11 7M8 15.5l11-7" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" /></svg>
						</button>
						<button class="transport-button" class:active={project.muted} type="button" title={project.muted ? "Unmute" : "Mute"} onclick={toggleMute}>
							{#if project.muted}
								<svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4Z" fill="currentColor" /><path d="m16 9 4 6M20 9l-4 6" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" /></svg>
							{:else}
								<Icon name="volumeLoud" size={17} weight="fill" />
							{/if}
						</button>
					</div>
					<div class="transport-center">
						<span class="transport-time">{formatTime(currentTime, true)}</span>
						<button class="skip-button" type="button" title="Previous frame" onclick={() => seekTo(currentTime - 1 / 60)}>
							<svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true"><path d="M17 5 8 12l9 7V5Z" fill="currentColor" /></svg>
						</button>
						<button class="play-button" type="button" aria-label={playing ? "Pause" : "Play"} onclick={togglePlayback}>
							{#if playing}
								<Icon name="pause" size={20} weight="fill" />
							{:else}
								<Icon name="play" size={20} weight="fill" />
							{/if}
						</button>
						<button class="skip-button" type="button" title="Next frame" onclick={() => seekTo(currentTime + 1 / 60)}>
							<svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5l9 7-9 7V5Z" fill="currentColor" /></svg>
						</button>
						<span class="transport-time">{formatTime(duration, true)}</span>
					</div>
					<div class="transport-group transport-right">
						<div class="speed-control">
							<input type="range" min="0.25" max="2" step="0.05" value={project.speed} aria-label="Playback speed" oninput={(event) => setSpeed(Number(event.currentTarget.value))} />
							<span>{Math.round(project.speed * 100)}%</span>
						</div>
						<button class="transport-button" type="button" title="Delete selection" onclick={removeSelection}>
							<Icon name="trash" size={17} />
						</button>
					</div>
				</div>
			</section>

			{#if tool === "scene"}
				<aside class="settings-panel">
					<header class="panel-header">
						<h2>Scene</h2>
						<label class="advanced-toggle"><span>Advanced</span><input type="checkbox" bind:checked={advancedScene} /><span class="toggle-track"></span></label>
					</header>
					<div class="panel-scroll">
						<div class="segmented">
							<button class:active={sceneTab === "image"} type="button" onclick={() => (sceneTab = "image")}>Image</button>
							<button class:active={sceneTab === "video"} type="button" onclick={() => (sceneTab = "video")}>Video</button>
							<button class:active={sceneTab === "colors"} type="button" onclick={() => (sceneTab = "colors")}>Colors</button>
						</div>
						{#if sceneTab === "colors"}
							<div class="color-grid">
								{#each wallpapers as wallpaper, index (wallpaper)}
									<button class:active={scene.wallpaper === wallpaper} class="color-tile" style={`background:${wallpaper}`} type="button" aria-label={`Gradient ${index + 1}`} onclick={() => setScene({ wallpaper })}></button>
								{/each}
								{#each solidColors as color (color)}
									<button class:active={scene.wallpaper === color} class="color-tile" style={`background:${color}`} type="button" aria-label={`Background ${color}`} onclick={() => setScene({ wallpaper: color })}></button>
								{/each}
							</div>
						{:else if sceneTab === "video"}
							<div class="wallpaper-grid">
								<button class="wallpaper add-wallpaper" type="button" aria-label="Add video wallpaper" title="Add video wallpaper" onclick={() => void pickWallpaper("video")}>
									<svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" /></svg>
								</button>
								{#if scene.wallpaper && isVideoWallpaper(scene.wallpaper)}
									<button class="wallpaper video-wallpaper active" type="button" aria-label="Current video wallpaper" title="Current video wallpaper">
										<video src={wallpaperUrl(scene.wallpaper)} muted loop autoplay playsinline></video>
									</button>
								{/if}
								{#each videoWallpapers as item (item.path)}
									<button class:active={scene.wallpaper === item.path} class="wallpaper video-wallpaper" type="button" aria-label={item.name} title={item.name} onclick={() => setScene({ wallpaper: item.path })}>
										<video src={wallpaperUrl(item.path)} muted loop preload="metadata" onmouseenter={(event) => void event.currentTarget.play().catch(() => undefined)} onmouseleave={(event) => event.currentTarget.pause()}></video>
									</button>
								{/each}
							</div>
						{:else}
							<div class="wallpaper-grid">
								<button class="wallpaper add-wallpaper" type="button" aria-label="Add wallpaper" title="Add wallpaper" onclick={() => void pickWallpaper()}>
									<svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" /></svg>
								</button>
								{#if desktopWallpaper}
									<button
										class:active={scene.wallpaper === `file:${desktopWallpaper}`}
										class="wallpaper"
										style={`background-image:url("${assetUrl(desktopWallpaper)}");background-size:cover;background-position:center;`}
										type="button"
										aria-label="Desktop"
										title="Desktop"
										onclick={() => setScene({ wallpaper: `file:${desktopWallpaper}` })}
									></button>
								{/if}
								{#if scene.wallpaper?.startsWith("file:")}
									<button class="wallpaper active" type="button" style={wallpaperCss()} aria-label="Current wallpaper" title="Current wallpaper"></button>
								{/if}
								{#each imageWallpapers as item (item.path)}
									<button class:active={scene.wallpaper === item.path} class="wallpaper" style={`background-image:url("${wallpaperUrl(item.path)}");background-size:cover;background-position:center;`} type="button" aria-label={item.name} title={item.name} onclick={() => setScene({ wallpaper: item.path })}></button>
								{/each}
							</div>
						{/if}
						<div class="preset-row" aria-label="Background presets">
							{#each scenePresets as preset (preset.id)}
								<button type="button" onclick={() => setScene(preset.scene)}>{preset.label}</button>
							{/each}
						</div>
						<label class="slider-row">
							<span>Padding</span>
							<input type="range" min="0" max="22" step="1" value={scene.padding} oninput={(event) => setScene({ padding: Number(event.currentTarget.value) })} />
						</label>
						<label class="slider-row">
							<span>Blur</span>
							<input type="range" min="0" max="24" step="1" value={scene.blur} oninput={(event) => setScene({ blur: Number(event.currentTarget.value) })} />
						</label>
						<label class="slider-row">
							<span>Shadow</span>
							<input type="range" min="0" max="90" step="1" value={scene.shadow} oninput={(event) => setScene({ shadow: Number(event.currentTarget.value) })} />
						</label>
						<label class="slider-row radius-row">
							<span>Radius</span>
							<input type="range" min="0" max="60" step="1" value={scene.radius} oninput={(event) => setScene({ radius: Number(event.currentTarget.value) })} />
						</label>
						<label class="switch-row">
							<span>Remove background</span>
							<input type="checkbox" checked={scene.removeBackground} onchange={(event) => setScene({ removeBackground: event.currentTarget.checked })} />
							<span class="toggle-track"></span>
						</label>
						{#if advancedScene}
						<div class="panel-block">
							<p class="panel-eyebrow">Audio</p>
							<label class="slider-row">
								<span>Volume · {project.muted ? "Muted" : `${project.volume}%`}</span>
								<input type="range" min="0" max="100" step="1" value={project.muted ? 0 : project.volume} oninput={(event) => setVolume(Number(event.currentTarget.value))} />
							</label>
							<label class="switch-row compact">
								<span>Mute audio</span>
								<input type="checkbox" checked={project.muted} onchange={(event) => { const muted = event.currentTarget.checked; commit((next) => { next.muted = muted; }); if (video) video.muted = muted; }} />
								<span class="toggle-track"></span>
							</label>
							<div class="field-row">
								<label class="field"><span>Fade in (s)</span><input type="number" min="0" max="5" step="0.1" value={project.fadeIn} onchange={(event) => commit((next) => { next.fadeIn = Math.max(0, Number(event.currentTarget.value)); })} /></label>
								<label class="field"><span>Fade out (s)</span><input type="number" min="0" max="5" step="0.1" value={project.fadeOut} onchange={(event) => commit((next) => { next.fadeOut = Math.max(0, Number(event.currentTarget.value)); })} /></label>
							</div>
						</div>
						{/if}
					</div>
				</aside>
			{:else if tool === "cursor"}
				<aside class="settings-panel">
					<header class="panel-header">
						<h2>Cursor</h2>
						<label class="advanced-toggle"><span>Show</span><input type="checkbox" checked={project.cursor.show} onchange={(event) => setCursor({ show: event.currentTarget.checked })} /><span class="toggle-track"></span></label>
					</header>
					<div class="panel-scroll">
						<label class="switch-row compact">
							<span>Always use pointer</span>
							<input type="checkbox" checked={project.cursor.style === "pointer"} onchange={(event) => setCursor({ style: event.currentTarget.checked ? "pointer" : "default" })} />
							<span class="toggle-track"></span>
						</label>
						<div class="cursor-style-grid">
							{#each cursorStyles as style (style)}
								<button class:active={project.cursor.style === style} data-style={style} type="button" aria-label={`Cursor ${style}`} onclick={() => setCursor({ style })}>
									{#if style === "circle" || style === "dot"}
										<span class="cursor-dot"></span>
									{:else}
										<img src={cursorAsset(style)} width="22" height="22" alt="" />
									{/if}
								</button>
							{/each}
						</div>
						<label class="cursor-size-row">
							<img src={cursorArrow} width="14" height="14" alt="" />
							<input type="range" min="2" max="12" step="0.5" value={project.cursor.size} aria-label="Cursor size" oninput={(event) => setCursor({ size: Number(event.currentTarget.value) })} />
							<img src={cursorArrow} width="26" height="26" alt="" />
						</label>
						<p class="panel-eyebrow">Click Effects</p>
						<div class="click-effect-grid">
							{#each clickEffects.filter((effect) => effect !== "none") as effect (effect)}
								<button class:active={project.cursor.clickEffect === effect} type="button" aria-label={effect} onclick={() => setCursor({ clickEffect: effect })}>
									{#if effect === "dot"}
										<span class="effect-dot"></span>
									{:else if effect === "ripple" || effect === "ring"}
										<span class:burst={effect === "ring"} class="effect-ring"></span>
									{:else}
										<span class="effect-burst"></span>
									{/if}
								</button>
							{/each}
						</div>
						<label class="switch-row compact">
							<span>Scale on click</span>
							<input type="checkbox" checked={project.cursor.scaleOnClick} onchange={(event) => setCursor({ scaleOnClick: event.currentTarget.checked })} />
							<span class="toggle-track"></span>
						</label>
						<label class="switch-row compact">
							<span>Hide when idle</span>
							<input type="checkbox" checked={project.cursor.hideWhenIdle} onchange={(event) => setCursor({ hideWhenIdle: event.currentTarget.checked })} />
							<span class="toggle-track"></span>
						</label>
					</div>
				</aside>
			{:else if tool === "webcam"}
				<aside class="settings-panel">
					<header class="panel-header"><h2>Webcam</h2><span class="panel-hint">Overlay</span></header>
					<div class="panel-scroll">
						{#if !selected?.webcam}
							<div class="webcam-empty">
								<span class="webcam-empty-icon"><Icon name="videocamera" size={20} /></span>
								<strong>Add a webcam video</strong>
								<p>Use your recorded camera or add a video to appear alongside your screen.</p>
								<button type="button" disabled={importingWebcam} onclick={() => void uploadWebcam()}>
									<svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 16V4m0 0-4 4m4-4 4 4M5 20h14" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" /></svg>
									{importingWebcam ? "Importing…" : "Upload footage"}
								</button>
							</div>
						{:else}
						<label class="switch-row compact">
							<span>Show webcam</span>
							<input type="checkbox" checked={project.webcam.enabled} onchange={(event) => setWebcam({ enabled: event.currentTarget.checked })} />
							<span class="toggle-track"></span>
						</label>
						<label class="slider-row">
							<span>Size · {Math.round(project.webcam.size)}%</span>
							<input type="range" min="10" max="55" step="1" value={project.webcam.size} oninput={(event) => setWebcam({ size: Number(event.currentTarget.value) })} />
						</label>
						<label class="slider-row">
							<span>Horizontal</span>
							<input type="range" min="0.05" max="0.95" step="0.01" value={project.webcam.x} oninput={(event) => setWebcam({ x: Number(event.currentTarget.value) })} />
						</label>
						<label class="slider-row">
							<span>Vertical</span>
							<input type="range" min="0.05" max="0.95" step="0.01" value={project.webcam.y} oninput={(event) => setWebcam({ y: Number(event.currentTarget.value) })} />
						</label>
						<p class="panel-eyebrow">Position</p>
						<div class="webcam-position-grid" aria-label="Camera position presets">
							{#each [{ x: 0.15, y: 0.15, label: "Top left" }, { x: 0.5, y: 0.15, label: "Top centre" }, { x: 0.85, y: 0.15, label: "Top right" }, { x: 0.15, y: 0.5, label: "Middle left" }, { x: 0.5, y: 0.5, label: "Centre" }, { x: 0.85, y: 0.5, label: "Middle right" }, { x: 0.15, y: 0.85, label: "Bottom left" }, { x: 0.5, y: 0.85, label: "Bottom centre" }, { x: 0.85, y: 0.85, label: "Bottom right" }] as preset (preset.label)}
								<button type="button" aria-label={preset.label} title={preset.label} class:active={Math.abs(project.webcam.x - preset.x) < 0.02 && Math.abs(project.webcam.y - preset.y) < 0.02} onclick={() => setWebcam({ x: preset.x, y: preset.y })}></button>
							{/each}
						</div>
						<p class="panel-eyebrow">Shape</p>
						<div class="webcam-shape-row">
							{#each WEBCAM_SHAPES as item (item.id)}
								<button class:active={project.webcam.shape === item.id} type="button" onclick={() => setWebcam({ shape: item.id })}>{item.label}</button>
							{/each}
						</div>
						{#if project.webcam.shape !== "circle"}
							<label class="slider-row">
								<span>Roundness · {Math.round(project.webcam.radius)}%</span>
								<input type="range" min="0" max="100" step="1" value={project.webcam.radius} oninput={(event) => setWebcam({ radius: Number(event.currentTarget.value) })} />
							</label>
						{/if}
						<label class="switch-row compact">
							<span>Mirror</span>
							<input type="checkbox" checked={project.webcam.mirror} onchange={(event) => setWebcam({ mirror: event.currentTarget.checked })} />
							<span class="toggle-track"></span>
						</label>
						<label class="switch-row compact">
							<span>Soft blur frame</span>
							<input type="checkbox" checked={project.webcam.previewFrame === "soft-blur"} onchange={(event) => setWebcam({ previewFrame: event.currentTarget.checked ? "soft-blur" : "standard" })} />
							<span class="toggle-track"></span>
						</label>
						<label class="switch-row compact">
							<span>React to zoom</span>
							<input type="checkbox" checked={project.webcam.reactToZoom} onchange={(event) => setWebcam({ reactToZoom: event.currentTarget.checked })} />
							<span class="toggle-track"></span>
						</label>
						{/if}
					</div>
				</aside>
			{:else if tool === "zoom"}
				<aside class="settings-panel">
					<header class="panel-header"><h2>Zoom</h2><span class="panel-hint">Auto + manual</span></header>
					<div class="panel-scroll">
						<button class="primary-wide" type="button" onclick={addZoom}>Add zoom at playhead</button>
						<button class="secondary-wide" type="button" onclick={autoZoomFromClicks}>Auto zoom from clicks</button>
						<div class="panel-block">
							<p class="panel-eyebrow">Regions</p>
							{#if project.zooms.length === 0}
								<p class="panel-empty-copy">No zoom regions. Add one and the preview will animate into it.</p>
							{/if}
							<div class="stack-list">
								{#each project.zooms as region (region.id)}
									<button class:active={activeZoom === region.id} type="button" onclick={() => (activeZoom = region.id)}>
										<span>Zoom · {region.scale.toFixed(1)}×</span>
										<span>{formatTime(region.start)} – {formatTime(region.end)}</span>
									</button>
								{/each}
							</div>
						</div>
						{#if activeZh}
							<label class="slider-row"><span>Scale</span><input type="range" min="1.05" max="2.5" step="0.05" value={activeZh.scale} oninput={(event) => updateZoom(activeZh!.id, { scale: Number(event.currentTarget.value) })} /></label>
							<label class="slider-row"><span>Focus X</span><input type="range" min="0" max="1" step="0.01" value={activeZh.x} oninput={(event) => updateZoom(activeZh!.id, { x: Number(event.currentTarget.value) })} /></label>
							<label class="slider-row"><span>Focus Y</span><input type="range" min="0" max="1" step="0.01" value={activeZh.y} oninput={(event) => updateZoom(activeZh!.id, { y: Number(event.currentTarget.value) })} /></label>
							<button class="delete-wide" type="button" onclick={removeSelection}>Delete zoom</button>
						{/if}
					</div>
				</aside>
			{:else if tool === "annotations"}
				<aside class="settings-panel">
					<header class="panel-header"><h2>Annotation</h2><span class="panel-hint">Text · Image · Arrow · Blur</span></header>
					<div class="panel-scroll">
						<div class="annotation-tabs">
							{#each [{ id: "text", label: "Text" }, { id: "image", label: "Image" }, { id: "arrow", label: "Arrow" }, { id: "blur", label: "Blur" }] as item (item.id)}
								<button class:active={annotationKind === item.id} type="button" onclick={() => (annotationKind = item.id as AnnotationKind)}>{item.label}</button>
							{/each}
						</div>
						<button class="primary-wide" type="button" onclick={() => addAnnotation()}>Add {annotationKind} annotation</button>
						{#if selectedAnnotation}
							<div class="panel-block">
								<p class="panel-eyebrow">{selectedAnnotation.kind === "text" ? "Text Content" : "Annotation"}</p>
								{#if selectedAnnotation.kind === "text" || selectedAnnotation.kind === "image"}
									<textarea bind:value={selectedAnnotation.text} oninput={() => updateAnnotation(selectedAnnotation!.id, { text: selectedAnnotation!.text })}></textarea>
								{/if}
								<div class="field-row">
									<label class="field"><span>Font size</span><input type="number" min="10" max="120" value={selectedAnnotation.size} onchange={(event) => updateAnnotation(selectedAnnotation!.id, { size: Number(event.currentTarget.value) })} /></label>
									<label class="field"><span>Text colour</span><input type="color" value={selectedAnnotation.color} oninput={(event) => updateAnnotation(selectedAnnotation!.id, { color: event.currentTarget.value })} /></label>
								</div>
								<div class="field-row">
									<label class="field"><span>Background</span><input type="color" value={selectedAnnotation.background} oninput={(event) => updateAnnotation(selectedAnnotation!.id, { background: event.currentTarget.value })} /></label>
									<label class="field"><span>Align</span>
										<select value={selectedAnnotation.align} onchange={(event) => updateAnnotation(selectedAnnotation!.id, { align: event.currentTarget.value as Align })}>
											<option value="left">Left</option>
											<option value="center">Center</option>
											<option value="right">Right</option>
										</select>
									</label>
								</div>
								<div class="format-row">
									<button class:active={selectedAnnotation.bold} type="button" title="Bold" onclick={() => updateAnnotation(selectedAnnotation!.id, { bold: !selectedAnnotation!.bold })}>B</button>
									<button class:active={selectedAnnotation.italic} type="button" title="Italic" onclick={() => updateAnnotation(selectedAnnotation!.id, { italic: !selectedAnnotation!.italic })}>I</button>
									<button class:active={selectedAnnotation.underline} type="button" title="Underline" onclick={() => updateAnnotation(selectedAnnotation!.id, { underline: !selectedAnnotation!.underline })}>U</button>
								</div>
								<p class="panel-eyebrow">Timing</p>
								<div class="field-row">
									<label class="field"><span>Start</span><input type="number" min="0" step="0.1" value={selectedAnnotation.start} onchange={(event) => updateAnnotation(selectedAnnotation!.id, { start: Number(event.currentTarget.value) })} /></label>
									<label class="field"><span>End</span><input type="number" min="0" step="0.1" value={selectedAnnotation.end} onchange={(event) => updateAnnotation(selectedAnnotation!.id, { end: Number(event.currentTarget.value) })} /></label>
								</div>
								<button class="delete-wide" type="button" onclick={removeSelection}>Delete annotation</button>
							</div>
						{:else}
							<p class="panel-empty-copy">Pick an annotation on the timeline or the preview to style it.</p>
						{/if}
					</div>
				</aside>
			{:else if tool === "captions"}
				<aside class="settings-panel">
					<header class="panel-header"><h2>Captions</h2><span class="panel-hint">SRT ready</span></header>
					<div class="panel-scroll">
						<button class="primary-wide" type="button" onclick={addCaption}>Add caption at playhead</button>
						<div class="panel-block">
							<div class="stack-list">
								{#each project.captions as caption (caption.id)}
									<button class:active={activeCaption === caption.id} type="button" onclick={() => (activeCaption = caption.id)}>
										<span>{caption.text || "Empty caption"}</span>
										<span>{formatTime(caption.start)} – {formatTime(caption.end)}</span>
									</button>
								{/each}
								{#if project.captions.length === 0}
									<p class="panel-empty-copy">No captions yet. Add one at the playhead, or generate them from the captions phase.</p>
								{/if}
							</div>
						</div>
						{#if selectedCaption}
							<div class="panel-block">
								<label class="field"><span>Text</span><textarea bind:value={selectedCaption.text} oninput={() => updateCaption(selectedCaption!.id, { text: selectedCaption!.text })}></textarea></label>
								<div class="field-row">
									<label class="field"><span>Start</span><input type="number" min="0" step="0.1" value={selectedCaption.start} onchange={(event) => updateCaption(selectedCaption!.id, { start: Number(event.currentTarget.value) })} /></label>
									<label class="field"><span>End</span><input type="number" min="0" step="0.1" value={selectedCaption.end} onchange={(event) => updateCaption(selectedCaption!.id, { end: Number(event.currentTarget.value) })} /></label>
								</div>
								<button class="delete-wide" type="button" onclick={removeSelection}>Delete caption</button>
							</div>
						{/if}
						{#if project.captions.length > 0}
							<div class="panel-block">
								<div class="caption-preset-grid" aria-label="Caption presets">
									{#each captionPresets.slice(0, 2) as preset (preset.id)}
										<button
											type="button"
											class:active={project.captionStyle.size === preset.style.size && project.captionStyle.color === preset.style.color && project.captionStyle.background === preset.style.background}
											onclick={() => commit((next) => { next.captionStyle = { ...preset.style }; })}
										>
											<span class="caption-preset-sample" style={`background:${preset.style.background === "#ffffff" ? "#e8e8ea" : "#08080a"};color:${preset.style.color};`}>Make it clear</span>
										</button>
									{/each}
								</div>
								<label class="caption-size-row">
									<span class="caption-size-small">Aa</span>
									<input type="range" min="12" max="64" step="1" value={project.captionStyle.size} aria-label="Caption size" oninput={(event) => commit((next) => { next.captionStyle.size = Number(event.currentTarget.value); })} />
									<span class="caption-size-large">Aa</span>
								</label>
								<div class="field-row">
									<label class="field"><span>Text colour</span><input type="color" value={project.captionStyle.color} oninput={(event) => commit((next) => { next.captionStyle.color = event.currentTarget.value; })} /></label>
									<label class="field"><span>Background</span><input type="color" value={project.captionStyle.background} oninput={(event) => commit((next) => { next.captionStyle.background = event.currentTarget.value; })} /></label>
								</div>
							</div>
							<div class="caption-export-row">
								<button type="button" disabled={captionExporting !== null} onclick={() => void exportCaptionFile("srt")}>{captionExporting === "srt" ? "Saving…" : "Export SRT"}</button>
								<button type="button" disabled={captionExporting !== null} onclick={() => void exportCaptionFile("vtt")}>{captionExporting === "vtt" ? "Saving…" : "Export VTT"}</button>
							</div>
						{/if}
					</div>
				</aside>
			{/if}
		</div>

		<section class="timeline">
			<div class="timeline-ruler" bind:this={trackViewport}>
				<div class="timeline-scroll">
					<div class="timeline-content" bind:this={timelineContent} style={`width:${timelineWidth}px;`} role="presentation" onclick={seekFromTrack}>
						<div class="timeline-ticks">
							{#each ticks as tick (tick)}
								<span style={`left:${(tick / duration) * 100}%`}>{formatTime(tick)}</span>
							{/each}
						</div>
						<div
							class="timeline-clip"
							style={selected?.thumbnail
								? `background-image:url("${assetUrl(selected.thumbnail)}");background-repeat:repeat-x;background-size:auto 100%;`
								: ""}
						>
							<div class="trim-shade start" style={`width:${trimStartPct}%`}></div>
							<div class="trim-shade end" style={`left:${trimEndPct}%;`}></div>
							{#each project.splits as split (split)}
								{#if split >= project.trimStart && split <= project.trimEnd}
									<span class="split-line" style={`left:${(split / duration) * 100}%`}></span>
								{/if}
							{/each}
							<button class="trim-handle" style={`left:${trimStartPct}%`} type="button" aria-label="Trim start" onpointerdown={(event) => beginTrim("start", event)}></button>
							<button class="trim-handle" style={`left:${trimEndPct}%`} type="button" aria-label="Trim end" onpointerdown={(event) => beginTrim("end", event)}></button>
						</div>
						{#if project.annotations.length > 0}
							<div class="timeline-lane annotation-lane">
								{#each project.annotations as annotation (annotation.id)}
									<button
										class:active={activeAnnotation === annotation.id}
										class="lane-chip annotation-chip"
										style={`left:${(annotation.start / duration) * 100}%;width:${Math.max(1.5, ((annotation.end - annotation.start) / duration) * 100)}%;`}
										type="button"
										title={annotation.text}
										onclick={(event) => { event.stopPropagation(); activeAnnotation = annotation.id; activeCaption = null; activeZoom = null; tool = "annotations"; }}
									>{annotation.kind === "text" ? annotation.text : annotation.kind}</button>
								{/each}
							</div>
						{/if}
						{#if project.captions.length > 0}
							<div class="timeline-lane caption-lane">
								{#each project.captions as caption (caption.id)}
									<button
										class:active={activeCaption === caption.id}
										class="lane-chip caption-chip"
										style={`left:${(caption.start / duration) * 100}%;width:${Math.max(1.5, ((caption.end - caption.start) / duration) * 100)}%;`}
										type="button"
										title={caption.text}
										onclick={(event) => { event.stopPropagation(); activeCaption = caption.id; activeAnnotation = null; activeZoom = null; tool = "captions"; }}
									>{caption.text}</button>
								{/each}
							</div>
						{/if}
						{#if project.zooms.length > 0}
							<div class="timeline-lane zoom-lane">
								{#each project.zooms as region (region.id)}
									<div
										class:active={activeZoom === region.id}
										class="lane-chip zoom-chip"
										role="button"
										tabindex="0"
										style={`left:${(region.start / duration) * 100}%;width:${Math.max(1.5, ((region.end - region.start) / duration) * 100)}%;`}
										title={`Zoom ${region.scale.toFixed(1)}×`}
										onclick={(event) => { event.stopPropagation(); activeZoom = region.id; activeAnnotation = null; activeCaption = null; tool = "zoom"; }}
										onkeydown={(event) => { if (event.key === "Enter" || event.key === " ") activeZoom = region.id; }}
									>
										<span class="zoom-chip-label">Zoom {region.scale.toFixed(1)}×</span>
										{#if activeZoom === region.id}
											<span
												class="zoom-edge start"
												role="presentation"
												onpointerdown={(event) => beginZoomTrim(region.id, "start", event)}
											></span>
											<span
												class="zoom-edge end"
												role="presentation"
												onpointerdown={(event) => beginZoomTrim(region.id, "end", event)}
											></span>
										{/if}
									</div>
								{/each}
							</div>
						{/if}
						<span class="playhead-line" class:scrubbing style={`left:${playheadPct}%`}></span>
						<span
							class="playhead-cap"
							class:scrubbing
							style={`left:${playheadPct}%`}
							role="slider"
							tabindex="0"
							aria-label="Playhead"
							aria-valuemin="0"
							aria-valuemax={Math.round(duration)}
							aria-valuenow={Math.round(currentTime)}
							onpointerdown={beginScrub}
							onpointermove={moveScrub}
							onpointerup={finishScrub}
							onpointercancel={finishScrub}
							onclick={(event) => event.stopPropagation()}
							onkeydown={(event) => {
								const step = event.shiftKey ? 1 : 1 / 30;
								if (event.key === "ArrowLeft") {
									event.preventDefault();
									seekTo(currentTime - step);
								} else if (event.key === "ArrowRight") {
									event.preventDefault();
									seekTo(currentTime + step);
								}
							}}
						></span>
					</div>
				</div>
			</div>
		</section>

		{#if toast}
			<button class="toast" type="button" onclick={() => (toast = null)}>{toast}</button>
		{/if}
	</div>
{/if}

{#if settingsOpen}
	<div class="modal-backdrop" role="presentation" tabindex="-1" onclick={closeSettings} onkeydown={(event) => { if (event.key === "Escape") closeSettings(); }}>
		<div class="settings-modal" role="dialog" aria-modal="true" aria-label="Settings" tabindex="-1" onclick={(event) => event.stopPropagation()} onkeydown={(event) => event.stopPropagation()}>
			<aside class="settings-nav">
				<button class="modal-close" type="button" aria-label="Close settings" onclick={closeSettings}>×</button>
				{#each [{ id: "general", label: "General", icon: "gear" }, { id: "recording", label: "Recording", icon: "camera" }, { id: "motion", label: "Motion", icon: "motion" }, { id: "shortcuts", label: "Shortcuts", icon: "keyboard" }, { id: "files", label: "Files", icon: "folder" }, { id: "advanced", label: "Advanced", icon: "sliders" }] as item (item.id)}
					<button class:active={settingsSection === item.id} type="button" onclick={() => (settingsSection = item.id as typeof settingsSection)}>
						{#if item.icon === "gear"}
							<svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4Z" fill="none" stroke="currentColor" stroke-width="1.6" /><path d="M19.4 13.5a7.7 7.7 0 0 0 0-3l1.8-1.3-1.6-2.8-2.2.8a7.5 7.5 0 0 0-2.6-1.5L14.4 3h-3.2l-.4 2.7A7.5 7.5 0 0 0 8.2 7l-2.2-.8-1.6 2.8 1.8 1.3a7.7 7.7 0 0 0 0 3l-1.8 1.3 1.6 2.8 2.2-.8a7.5 7.5 0 0 0 2.6 1.5l.4 2.7h3.2l.4-2.7a7.5 7.5 0 0 0 2.6-1.5l2.2.8 1.6-2.8-1.8-1.3Z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" /></svg>
						{:else if item.icon === "camera"}
							<svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="6" width="13" height="12" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.6" /><path d="m16 10 5-3v10l-5-3" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" /></svg>
						{:else if item.icon === "motion"}
							<svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 17c3-8 5 2 8-6s5 6 8-3" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" /></svg>
						{:else if item.icon === "keyboard"}
							<svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="6" width="18" height="12" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.5" /><path d="M7 10h.01M10 10h.01M13 10h.01M16 10h.01M8 14h8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" /></svg>
						{:else if item.icon === "folder"}
							<svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7.5A1.5 1.5 0 0 1 4.5 6H9l2 2h8.5A1.5 1.5 0 0 1 21 9.5v8A1.5 1.5 0 0 1 19.5 19h-15A1.5 1.5 0 0 1 3 17.5v-10Z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" /></svg>
						{:else}
							<svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" /><circle cx="9" cy="7" r="2" fill="currentColor" /><circle cx="15" cy="12" r="2" fill="currentColor" /><circle cx="8" cy="17" r="2" fill="currentColor" /></svg>
						{/if}
						{item.label}
					</button>
				{/each}
			</aside>
			<div class="settings-content">
				{#if settingsSection === "general"}
					<h2>General</h2>
					<div class="settings-card">
						<div class="settings-card-head"><span>Appearance</span></div>
						<div class="appearance-options">
							<button class="appearance-tile" class:active={settings.theme === "light"} type="button" onclick={() => chooseTheme("light")}>
								<span class="appearance-preview"><img src={editorLightPreview} alt="" draggable="false" /></span>Light
							</button>
							<button class="appearance-tile" class:active={settings.theme === "dark"} type="button" onclick={() => chooseTheme("dark")}>
								<span class="appearance-preview"><img src={editorDarkPreview} alt="" draggable="false" /></span>Dark
							</button>
							<button class="appearance-tile" class:active={settings.theme === "system"} type="button" onclick={() => chooseTheme("system")}>
								<span class="appearance-preview system">
									<img class="system-light" src={editorLightPreview} alt="" draggable="false" />
									<img class="system-dark" src={editorDarkPreview} alt="" draggable="false" />
								</span>System
							</button>
						</div>
					</div>
					<div class="settings-card row-card">
						<div><strong>Language</strong><span>Choose the language used throughout Recordly.</span></div>
						<select aria-label="Language" value={settings.language} onchange={(event) => updateSettings({ language: event.currentTarget.value })}><option value="en">English</option></select>
					</div>
					<h3>App behavior</h3>
					<div class="settings-card list-card">
						<label class="settings-row"><span><strong>Show Recordly in the taskbar</strong><em>Keep Recordly available in the taskbar while the app is open.</em></span><input type="checkbox" checked={!settings.hideFromTaskbar} onchange={(event) => void toggleTaskbar(!event.currentTarget.checked)} /><span class="toggle-track"></span></label>
						<label class="settings-row"><span><strong>Hide from taskbar while recording</strong><em>Recording controls stay available in the system tray and on screen.</em></span><input type="checkbox" checked={settings.hideDockWhileRecording} onchange={(event) => updateSettings({ hideDockWhileRecording: event.currentTarget.checked })} /><span class="toggle-track"></span></label>
						<label class="settings-row"><span><strong>Launch at login</strong><em>Open Recordly automatically when you sign in.</em></span><input type="checkbox" checked={launchAtLogin} onchange={(event) => toggleLaunchAtLogin(event.currentTarget.checked)} /><span class="toggle-track"></span></label>
					</div>
					<h3>Storage</h3>
					<p class="settings-lead">Changing this location affects future recordings. Existing files stay in their current folders.</p>
					<div class="settings-card row-card">
						<div><strong>Recordings folder</strong><span>{recordingsDir || "%USERPROFILE%\\Videos\\Recordly"}</span></div>
						<div class="row-actions">
							<button type="button" onclick={() => void openRecordingsFolder()}>Open folder</button>
							<button type="button" onclick={() => void changeRecordingsFolder()}>Change folder</button>
						</div>
					</div>
					<div class="settings-card row-card">
						<div><strong>Projects folder</strong><span>{recordingsDir || "%USERPROFILE%\\Videos\\Recordly"}</span></div>
						<button type="button" onclick={() => void openRecordingsFolder()}>Open folder</button>
					</div>
				{:else if settingsSection === "recording"}
					<h2>Recording</h2>
					<p class="settings-lead">These preferences apply to new recordings.</p>
					<div class="settings-permissions">
						<div class="settings-permissions-head">
							<strong>Permissions</strong>
							<button type="button" onclick={refreshPermissions}>Check again</button>
						</div>
						<p>Manage access to your screen, microphone and camera.</p>
						<p class="settings-muted">Choose what to capture when you start a recording. Device access is managed by your operating system.</p>
					</div>
					<div class="settings-card row-card">
						<div><strong>Choose recording source</strong><span>Pick the display or window used for new recordings.</span></div>
						<button type="button" onclick={() => void showWindow("source-selector")}>Choose recording source</button>
					</div>
					<div class="settings-card list-card">
						<div class="settings-row"><span><strong>Microphone</strong><em>Allow Recordly to record your microphone.</em></span><span class="permission-state">{permissions.microphone ? "Allowed" : "Needs access"}</span></div>
						<div class="settings-row"><span><strong>Camera</strong><em>Allow Recordly to record your camera.</em></span><span class="permission-state">{permissions.camera ? "Allowed" : "Needs access"}</span></div>
					</div>
					<div class="settings-card list-card">
						<label class="settings-row"><span><strong>System audio</strong><em>Include desktop audio in new recordings.</em></span><input type="checkbox" checked={settings.systemAudio} onchange={(event) => updateSettings({ systemAudio: event.currentTarget.checked })} /><span class="toggle-track"></span></label>
						<label class="settings-row"><span><strong>Microphone</strong><em>Include a microphone in new recordings.</em></span><input type="checkbox" checked={settings.microphone} onchange={(event) => updateSettings({ microphone: event.currentTarget.checked })} /><span class="toggle-track"></span></label>
						<label class="settings-row"><span><strong>Camera</strong><em>Include the webcam in new recordings.</em></span><input type="checkbox" checked={settings.camera} onchange={(event) => updateSettings({ camera: event.currentTarget.checked })} /><span class="toggle-track"></span></label>
						<label class="settings-row"><span><strong>Capture cursor</strong><em>Store cursor telemetry for cursor styling.</em></span><input type="checkbox" checked={settings.captureCursor} onchange={(event) => updateSettings({ captureCursor: event.currentTarget.checked })} /><span class="toggle-track"></span></label>
						<label class="settings-row"><span><strong>Hide controls from captured video</strong><em>The HUD stays visible on your desktop.</em></span><input type="checkbox" checked={settings.hideControlsFromCapture} onchange={(event) => updateSettings({ hideControlsFromCapture: event.currentTarget.checked })} /><span class="toggle-track"></span></label>
					</div>
					<div class="settings-card row-card"><div><strong>Countdown</strong><span>Wait before a recording starts.</span></div>
						<select aria-label="Countdown" value={String(settings.countdown)} onchange={(event) => updateSettings({ countdown: Number(event.currentTarget.value) })}>
							<option value="0">Off</option>
							<option value="3">3 seconds</option>
							<option value="5">5 seconds</option>
							<option value="10">10 seconds</option>
						</select>
					</div>
					<h3>Devices</h3>
					<div class="settings-card row-card"><div><strong>Microphone</strong><span>Used when microphone capture is enabled.</span></div>
						<select aria-label="Microphone device" value={settings.microphoneName} onchange={(event) => updateSettings({ microphoneName: event.currentTarget.value })}>
							<option value="">System default</option>
							{#each settingsMics as device (device.deviceId)}<option value={device.label}>{device.label}</option>{/each}
						</select>
					</div>
					<div class="settings-card row-card"><div><strong>Camera</strong><span>Used when the floating camera preview is enabled.</span></div>
						<select aria-label="Camera device" value={settings.cameraName} onchange={(event) => updateSettings({ cameraName: event.currentTarget.value })}>
							<option value="">System default</option>
							{#each settingsCameras as device (device.deviceId)}<option value={device.label}>{device.label}</option>{/each}
						</select>
					</div>
					<h3>Quality</h3>
					<div class="settings-card row-card"><div><strong>Frame rate</strong><span>Recordings capture at {settings.frameRate} fps.</span></div><select aria-label="Recording frame rate" value={String(settings.frameRate)} onchange={(event) => updateSettings({ frameRate: Number(event.currentTarget.value) === 30 ? 30 : 60 })}><option value="60">60 fps</option><option value="30">30 fps</option></select></div>
					<div class="settings-card row-card"><div><strong>Bitrate</strong><span>H.264 at {settings.bitrateMbps} Mbps, source resolution.</span></div><select aria-label="Recording bitrate" value={String(settings.bitrateMbps)} onchange={(event) => { const value = Number(event.currentTarget.value); updateSettings({ bitrateMbps: value === 8 ? 8 : value === 12 ? 12 : 20 }); }}><option value="20">20 Mbps</option><option value="12">12 Mbps</option><option value="8">8 Mbps</option></select></div>
				{:else if settingsSection === "motion"}
					<h2>Motion</h2>
					<p class="settings-lead">Changes affect this project and are remembered for new projects.</p>
					<div class="settings-card list-card">
						<label class="settings-row"><span><strong>Reduce motion</strong><em>Minimise interface animation.</em></span><input type="checkbox" checked={settings.reduceMotion} onchange={(event) => { updateSettings({ reduceMotion: event.currentTarget.checked }); applyTheme(); }} /><span class="toggle-track"></span></label>
						<label class="settings-row"><span><strong>Automatically add zooms</strong><em>Add zooms to new recordings as they are captured.</em></span><input type="checkbox" checked={settings.autoZoom} onchange={(event) => updateSettings({ autoZoom: event.currentTarget.checked })} /><span class="toggle-track"></span></label>
						<label class="settings-row"><span><strong>Connect neighbouring zooms</strong><em>Smooth consecutive zoom regions into a continuous move.</em></span><input type="checkbox" checked={settings.connectZooms} onchange={(event) => updateSettings({ connectZooms: event.currentTarget.checked })} /><span class="toggle-track"></span></label>
						<label class="settings-row"><span><strong>Animated zoom</strong><em>Ease zoom regions in and out.</em></span><input type="checkbox" checked={settings.animatedZoom} onchange={(event) => updateSettings({ animatedZoom: event.currentTarget.checked })} /><span class="toggle-track"></span></label>
						<label class="settings-row"><span><strong>Cursor smoothing</strong><em>Smooth cursor movement in the preview.</em></span><input type="checkbox" checked={settings.cursorSmoothing} onchange={(event) => updateSettings({ cursorSmoothing: event.currentTarget.checked })} /><span class="toggle-track"></span></label>
					</div>
					<h3>Presets</h3>
					<p class="settings-muted">Applying a preset replaces zoom timing, cursor size, smoothing and click bounce. Preview each movement below.</p>
					<div class="motion-preset-grid">
						<button type="button" class:active={settings.motionPreset === "default"} onclick={() => updateSettings({ motionPreset: "default" })}>
							<span class="motion-thumb"><i></i></span>
							<strong>Focused</strong>
							<span>Snappier motion for demos, walkthroughs, and everyday recordings.</span>
						</button>
						<button type="button" class:active={settings.motionPreset === "dynamic"} onclick={() => updateSettings({ motionPreset: "dynamic" })}>
							<span class="motion-thumb cinematic"><i></i></span>
							<strong>Cinematic</strong>
							<span>Gentler motion with straighter cursor paths and fewer brief hover changes.</span>
						</button>
					</div>
				{:else if settingsSection === "files"}
					<h2>Files</h2>
					<p class="settings-lead">Changing these locations affects future recordings and projects.</p>
					<div class="settings-card row-card"><div><strong>Recordings folder</strong><span>%USERPROFILE%\Videos\Recordly</span></div><button type="button" onclick={() => selected && revealRecording(selected.path)}>Open folder</button></div>
					<div class="settings-card row-card"><div><strong>Projects folder</strong><span>%USERPROFILE%\Videos\Recordly</span></div><button type="button" onclick={() => selected && revealRecording(selected.path)}>Open folder</button></div>
					<div class="settings-card row-card"><div><strong>Exports</strong><span>Ask where to save each export.</span></div><span class="settings-static">Save dialog</span></div>
					<div class="settings-card row-card"><div><strong>Thumbnails</strong><span>Generated next to each recording as a JPG.</span></div><span class="settings-static">Enabled</span></div>
				{:else if settingsSection === "advanced"}
					<h2>Advanced</h2>
					<div class="settings-card list-card">
						<label class="settings-row"><span><strong>Hardware acceleration</strong><em>Use the Windows Graphics Capture encoder.</em></span><input type="checkbox" checked={settings.hardwareAcceleration} onchange={(event) => updateSettings({ hardwareAcceleration: event.currentTarget.checked })} /><span class="toggle-track"></span></label>
						<label class="settings-row"><span><strong>Diagnostics</strong><em>Write ffmpeg diagnostics when an export fails.</em></span><input type="checkbox" checked={settings.diagnostics} onchange={(event) => updateSettings({ diagnostics: event.currentTarget.checked })} /><span class="toggle-track"></span></label>
					</div>
					<h3>Maintenance</h3>
					<div class="settings-card row-card"><div><strong>Recording HUD</strong><span>Restore the floating bar to the bottom centre.</span></div><button type="button" onclick={resetHudPosition}>Reset position</button></div>
					<div class="settings-card row-card"><div><strong>Library cleanup</strong><span>{libraryStatus ? (libraryStatus.orphanedSidecars.length === 0 ? `No orphaned files · ${libraryStatus.unsavedProjects} recording(s) without a saved project` : `${libraryStatus.orphanedSidecars.length} orphaned file(s) · ${formatBytes(libraryStatus.orphanedBytes)}`) : "Scan the library for orphaned sidecars."}</span></div><button type="button" disabled={libraryCleaning} onclick={() => void runLibraryCleanup()}>{libraryCleaning ? "Cleaning…" : "Clean up"}</button></div>
					<div class="settings-card row-card"><div><strong>Onboarding</strong><span>Show the intro and permission walkthrough again.</span></div><button type="button" onclick={() => { settingsOpen = false; void showWindow("onboarding-intro"); }}>Show intro</button></div>
					<div class="settings-card row-card"><div><strong>App version</strong><span>Recordly 2.0.0 · Tauri 2</span></div><span class="settings-static">Up to date</span></div>
				{:else}
					<h2>Shortcuts</h2>
					<div class="settings-card list-card">
						{#each [["Play / pause", "Space"], ["Split at playhead", "S"], ["Undo", "Ctrl Z"], ["Redo", "Ctrl Shift Z"], ["Previous / next frame", "← / →"], ["Jump 5 seconds", "Shift ← / →"], ["Zoom timeline", "+ / −"], ["Delete selection", "Delete"]] as pair (pair[0])}
							<div class="shortcut-row"><span>{pair[0]}</span><kbd>{pair[1]}</kbd></div>
						{/each}
					</div>
				{/if}
			</div>
		</div>
	</div>
{/if}

{#if keyboardOpen}
	<div class="modal-backdrop" role="presentation" tabindex="-1" onclick={() => (keyboardOpen = false)} onkeydown={(event) => { if (event.key === "Escape") keyboardOpen = false; }}>
		<div class="shortcuts-popover" role="dialog" aria-label="Shortcuts" tabindex="-1" onclick={(event) => event.stopPropagation()} onkeydown={(event) => event.stopPropagation()}>
			<h3>Shortcuts & Tips</h3>
			{#each [["Play / pause", "Space"], ["Split at playhead", "S"], ["Undo / redo", "Ctrl Z / Ctrl Shift Z"], ["Frames", "← / →"], ["Zoom timeline", "+ / −"], ["Delete selection", "Delete"]] as pair (pair[0])}
				<div class="shortcut-row"><span>{pair[0]}</span><kbd>{pair[1]}</kbd></div>
			{/each}
			<button class="ghost-cta" type="button" onclick={() => (keyboardOpen = false)}>Close</button>
		</div>
	</div>
{/if}

<style>
	.library-shell,
	.editor-shell {
		position: relative;
		display: flex;
		width: 100%;
		height: 100%;
		flex-direction: column;
		overflow: hidden;
		background: var(--background);
		color: var(--foreground);
	}

	.library-titlebar {
		display: flex;
		align-items: center;
		justify-content: space-between;
		height: 42px;
		padding-inline: 18px 6px;
		border-bottom: 1px solid color-mix(in oklab, var(--border) 60%, transparent);
		background: var(--background-deep);
	}
	.library-title {
		font-size: 12px;
		font-weight: 600;
		letter-spacing: 0.01em;
	}
	.window-controls {
		display: flex;
		gap: 2px;
	}
	.window-control {
		display: grid;
		place-items: center;
		width: 38px;
		height: 28px;
		border: 0;
		border-radius: 6px;
		background: transparent;
		color: var(--muted);
		cursor: default;
	}
	.window-control:hover {
		background: color-mix(in oklab, var(--surface) 80%, transparent);
		color: var(--foreground);
	}
	.window-control[data-close="true"]:hover {
		background: var(--danger);
		color: #fff;
	}

	.library-body {
		display: flex;
		min-height: 0;
		flex: 1;
	}
	.library-sidebar {
		display: flex;
		width: 224px;
		flex-shrink: 0;
		flex-direction: column;
		gap: 8px;
		padding: 16px;
		background: var(--background-deep);
	}
	.library-brand {
		display: flex;
		align-items: center;
		gap: 9px;
		height: 30px;
		margin-bottom: 10px;
		padding-inline: 6px;
		font-size: 13.5px;
		font-weight: 600;
		letter-spacing: -0.01em;
	}
	.library-brand img {
		width: 22px;
		height: 22px;
	}
	.record-new,
	.record-cta {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 9px;
		height: 38px;
		border: 0;
		border-radius: 9px;
		background: #0a84ff;
		color: #fff;
		font: inherit;
		font-size: 13px;
		font-weight: 500;
		cursor: pointer;
	}
	.record-cta {
		height: 38px;
		padding-inline: 18px;
		background: var(--accent);
	}
	.record-new {
		margin-bottom: 12px;
	}
	.record-dot {
		width: 13px;
		height: 13px;
		border: 2px solid currentColor;
		border-radius: 50%;
		box-shadow: 0 0 0 2px color-mix(in oklab, currentColor 30%, transparent);
	}
	.library-nav {
		display: flex;
		flex: 1;
		flex-direction: column;
		gap: 4px;
	}
	.nav-item {
		display: flex;
		align-items: center;
		gap: 10px;
		height: 40px;
		padding-inline: 12px;
		border: 0;
		border-radius: 9px;
		background: transparent;
		color: var(--muted);
		font: inherit;
		font-size: 13px;
		text-align: left;
		cursor: pointer;
	}
	.nav-item:hover,
	.nav-item.active {
		background: var(--surface);
		color: var(--foreground);
	}
	.folders {
		margin-top: 12px;
		padding: 0 8px;
	}
	.folders-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		color: var(--muted);
		font-size: 11px;
		font-weight: 600;
	}
	.folder-add {
		width: 22px;
		height: 22px;
		border: 0;
		border-radius: 6px;
		background: transparent;
		color: var(--muted);
		font-size: 16px;
		cursor: pointer;
	}
	.folder-add:hover {
		background: var(--surface);
		color: var(--foreground);
	}
	.folders-empty {
		margin: 8px 0 0;
		color: color-mix(in oklab, var(--muted) 70%, transparent);
		font-size: 11px;
	}
	.folder-list {
		display: flex;
		flex-direction: column;
		gap: 1px;
		margin-top: 4px;
	}
	.folder-row {
		display: flex;
		align-items: center;
		border-radius: 7px;
	}
	.folder-row:hover,
	.folder-row.active {
		background: var(--surface);
	}
	.folder-open {
		display: flex;
		min-width: 0;
		flex: 1;
		align-items: center;
		gap: 9px;
		height: 32px;
		padding-inline: 8px;
		border: 0;
		border-radius: 7px;
		background: transparent;
		color: var(--muted);
		font: inherit;
		font-size: 12px;
		text-align: left;
		cursor: pointer;
	}
	.folder-row.active .folder-open {
		color: var(--foreground);
	}
	.folder-open span:nth-child(2) {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.folder-count {
		margin-left: auto;
		color: color-mix(in oklab, var(--muted) 55%, transparent);
		font-size: 10px;
	}
	.folder-remove {
		width: 20px;
		height: 20px;
		margin-right: 4px;
		border: 0;
		border-radius: 5px;
		background: transparent;
		color: var(--muted);
		font-size: 13px;
		line-height: 1;
		opacity: 0;
		cursor: pointer;
	}
	.folder-row:hover .folder-remove {
		opacity: 1;
	}
	.folder-remove:hover {
		background: color-mix(in oklab, var(--danger) 25%, transparent);
		color: #fff;
	}
	.settings-link {
		margin-top: auto;
	}
	.library-main {
		display: flex;
		min-width: 0;
		flex: 1;
		flex-direction: column;
		margin: 26px 8px 8px 0;
		padding: 30px 40px 40px;
		overflow-y: auto;
		border-radius: 16px;
		background: var(--surface);
	}
	.project-head h1 {
		margin: 0;
		font-size: 20px;
		font-weight: 600;
		letter-spacing: -0.02em;
	}
	.project-head h1 span {
		margin-left: 10px;
		color: var(--muted);
		font-size: 12px;
		font-weight: 400;
		letter-spacing: 0;
	}
	.project-toolbar {
		display: flex;
		gap: 12px;
		margin-top: 16px;
	}
	.search-field {
		display: flex;
		flex: 1;
		align-items: center;
		gap: 9px;
		height: 42px;
		padding-inline: 13px;
		border-radius: 10px;
		background: var(--background);
		color: var(--muted);
	}
	.search-field input {
		flex: 1;
		min-width: 0;
		border: 0;
		background: transparent;
		color: var(--foreground);
		font: inherit;
		font-size: 13px;
		outline: none;
	}
	.search-field input::placeholder {
		color: color-mix(in oklab, var(--muted) 65%, transparent);
	}
	.toolbar-import {
		display: flex;
		align-items: center;
		gap: 8px;
		height: 40px;
		padding-inline: 16px;
		border: 1px solid var(--border);
		border-radius: 10px;
		background: var(--background);
		color: var(--foreground);
		font: inherit;
		font-size: 13px;
		cursor: pointer;
	}
	.toolbar-import:hover {
		background: var(--default-hover);
	}
	.project-filters {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		margin-top: 16px;
	}
	.filter-chips {
		display: flex;
		align-items: center;
		gap: 4px;
	}
	.filter-chips button {
		display: flex;
		align-items: center;
		gap: 6px;
		height: 32px;
		padding-inline: 12px;
		border: 1px solid transparent;
		border-radius: 8px;
		background: transparent;
		color: var(--muted);
		font: inherit;
		font-size: 12px;
		cursor: pointer;
	}
	.filter-chips button:hover {
		color: var(--foreground);
	}
	.filter-chips button.active {
		border-color: var(--border);
		background: var(--background);
		color: var(--foreground);
	}
	.filter-chips .danger-chip {
		color: var(--danger);
	}
	.sort-row select,
	.settings-content select {
		height: 32px;
		padding-inline: 10px;
		border: 0;
		border-radius: 8px;
		background: transparent;
		color: var(--muted);
		font: inherit;
		font-size: 12px;
	}
	.project-grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 280px), 1fr));
		gap: 34px 36px;
		margin-top: 26px;
	}
	@media (min-width: 1440px) {
		.project-grid {
			grid-template-columns: repeat(4, minmax(0, 1fr));
		}
	}
	.project-card {
		position: relative;
		min-width: 0;
	}
	.project-card.selected .project-thumb {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
	.project-open {
		display: flex;
		width: 100%;
		flex-direction: column;
		border: 0;
		background: transparent;
		color: inherit;
		font: inherit;
		text-align: left;
		cursor: pointer;
	}
	.project-thumb {
		position: relative;
		display: block;
		aspect-ratio: 16 / 9;
		overflow: hidden;
		border-radius: 12px;
		background: #0b1220;
		box-shadow: 0 1px 0 rgb(255 255 255 / 5%) inset;
	}
	.project-thumb img {
		width: 100%;
		height: 100%;
		object-fit: cover;
		transition: transform 180ms ease;
	}
	.project-card:hover .project-thumb img {
		transform: scale(1.015);
	}
	.project-thumb-fallback {
		display: grid;
		place-items: center;
		width: 100%;
		height: 100%;
		color: var(--muted);
	}
	.select-check {
		position: absolute;
		top: 8px;
		right: 8px;
		display: grid;
		place-items: center;
		width: 22px;
		height: 22px;
		border: 1px solid rgb(255 255 255 / 55%);
		border-radius: 6px;
		background: rgb(0 0 0 / 35%);
		color: #fff;
	}
	.select-check.checked {
		border-color: var(--accent);
		background: var(--accent);
	}
	.project-caption {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 10px;
		padding-top: 12px;
	}
	.project-caption-main {
		display: flex;
		min-width: 0;
		flex: 1;
		flex-direction: column;
		gap: 6px;
	}
	.project-name {
		display: -webkit-box;
		overflow: hidden;
		padding: 0;
		border: 0;
		background: transparent;
		color: var(--foreground);
		font: inherit;
		font-size: 13.5px;
		font-weight: 500;
		line-height: 1.35;
		text-align: left;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		cursor: pointer;
	}
	.project-meta-row {
		display: flex;
		min-width: 0;
		flex-wrap: wrap;
		align-items: center;
		gap: 7px;
		color: var(--muted);
		font-size: 11px;
	}
	.project-avatar {
		display: grid;
		place-items: center;
		width: 18px;
		height: 18px;
		border-radius: 50%;
		background: color-mix(in oklab, var(--accent) 30%, var(--surface));
		color: var(--foreground);
		font-size: 8px;
		font-weight: 700;
	}
	.project-date {
		font-size: 11px;
	}
	.project-local {
		padding: 2px 7px;
		border-radius: 999px;
		background: var(--default);
		color: var(--muted);
		font-size: 10px;
	}
	.project-size {
		font-size: 10.5px;
	}
	.project-menu-anchor {
		position: relative;
		flex-shrink: 0;
	}
	.project-menu {
		display: grid;
		place-items: center;
		width: 30px;
		height: 30px;
		border: 0;
		border-radius: 8px;
		background: transparent;
		color: var(--muted);
		cursor: pointer;
	}
	.project-menu:hover {
		background: var(--default-hover);
		color: var(--foreground);
	}
	.project-menu-popover {
		position: absolute;
		top: calc(100% + 4px);
		right: 0;
		z-index: 30;
		display: flex;
		width: 180px;
		flex-direction: column;
		gap: 1px;
		padding: 5px;
		border: 1px solid var(--separator);
		border-radius: 10px;
		background: var(--overlay);
		box-shadow: 0 12px 30px rgb(0 0 0 / 32%);
	}
	.project-menu-popover button {
		display: flex;
		align-items: center;
		height: 30px;
		padding-inline: 9px;
		border: 0;
		border-radius: 6px;
		background: transparent;
		color: var(--foreground);
		font: inherit;
		font-size: 11.5px;
		text-align: left;
		cursor: pointer;
	}
	.project-menu-popover button:hover {
		background: var(--default-hover);
	}
	.project-menu-popover button.danger {
		color: #ff9b9b;
	}
	.menu-label {
		margin: 5px 0 2px;
		padding-inline: 9px;
		color: var(--muted);
		font-size: 9px;
		font-weight: 600;
		letter-spacing: 0.08em;
		text-transform: uppercase;
	}
	.menu-folder-dot {
		display: inline-block;
		width: 8px;
		height: 8px;
		margin-right: 7px;
		border-radius: 2px;
	}
	.menu-check {
		float: right;
		color: var(--accent);
	}
	.library-empty {
		display: grid;
		flex: 1;
		place-items: start center;
		align-content: start;
		padding: 76px 20px 40px;
		text-align: center;
	}
	.empty-icon {
		display: grid;
		place-items: center;
		width: 58px;
		height: 58px;
		border-radius: 16px;
		background: var(--background);
		color: var(--muted);
	}
	.library-empty h2 {
		margin: 16px 0 6px;
		font-size: 17px;
		font-weight: 500;
	}
	.library-empty p {
		max-width: 380px;
		margin: 0;
		color: var(--muted);
		font-size: 12.5px;
		line-height: 1.55;
	}
	.empty-actions {
		display: flex;
		gap: 8px;
		margin-top: 18px;
	}
	.ghost-cta {
		height: 38px;
		padding-inline: 18px;
		border: 0;
		border-radius: 10px;
		background: var(--default);
		color: var(--foreground);
		font: inherit;
		font-size: 13px;
		cursor: pointer;
	}
	.ghost-cta:hover {
		background: var(--default-hover);
	}
	.library-status,
	.library-error {
		margin-top: 24px;
		color: var(--muted);
		font-size: 13px;
	}
	.library-error {
		color: var(--danger);
	}
	.toast {
		position: absolute;
		bottom: 22px;
		left: 50%;
		z-index: 80;
		padding: 10px 16px;
		border: 1px solid var(--border);
		border-radius: 10px;
		background: var(--overlay);
		color: var(--foreground);
		font: inherit;
		font-size: 12px;
		box-shadow: 0 12px 40px rgb(0 0 0 / 45%);
		transform: translateX(-50%);
		cursor: pointer;
	}

	/* Editor */
	.titlebar {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 16px;
		height: 52px;
		padding-inline: 16px 8px;
		border-bottom: 1px solid color-mix(in oklab, var(--border) 55%, transparent);
		background: var(--background-deep);
	}
	.titlebar-left {
		display: flex;
		min-width: 0;
		align-items: center;
		gap: 10px;
	}
	.home-button {
		display: flex;
		align-items: center;
		gap: 7px;
		height: 32px;
		padding-inline: 8px;
		border: 0;
		border-radius: 8px;
		background: transparent;
		color: var(--foreground);
		font: inherit;
		font-size: 12.5px;
		font-weight: 500;
		cursor: pointer;
	}
	.home-button:hover {
		background: var(--surface);
	}
	.crumb-separator {
		color: color-mix(in oklab, var(--muted) 40%, transparent);
		font-size: 14px;
	}
	.project-title {
		overflow: hidden;
		color: var(--muted);
		font-size: 12.5px;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.titlebar-actions {
		display: flex;
		align-items: center;
		gap: 4px;
	}
	.icon-action {
		display: grid;
		place-items: center;
		width: 34px;
		height: 34px;
		border: 0;
		border-radius: 8px;
		background: transparent;
		color: var(--muted);
		cursor: pointer;
	}
	.icon-action:hover:not(:disabled) {
		background: var(--surface);
		color: var(--foreground);
	}
	.icon-action:disabled {
		opacity: 0.35;
		cursor: not-allowed;
	}
	.titlebar-divider {
		width: 1px;
		height: 20px;
		margin-inline: 8px;
		background: var(--border);
	}
	.save-to-device {
		display: flex;
		align-items: center;
		gap: 8px;
		height: 36px;
		padding-inline: 18px;
		border: 0;
		border-radius: 9px;
		background: #0a84ff;
		color: #fff;
		font: inherit;
		font-size: 12.5px;
		font-weight: 500;
		cursor: pointer;
	}
	.save-to-device:hover {
		background: #1b8dff;
	}
	.export-anchor {
		position: relative;
	}
	.export-popover {
		position: absolute;
		top: calc(100% + 10px);
		right: 0;
		z-index: 60;
		width: 356px;
		padding: 18px;
		border: 1px solid var(--separator);
		border-radius: 14px;
		background: var(--panel-deep);
		box-shadow: 0 24px 70px rgb(0 0 0 / 60%);
	}
	.panel-eyebrow {
		margin: 14px 0 8px;
		color: var(--muted);
		font-size: 10px;
		font-weight: 600;
		letter-spacing: 0.08em;
		text-transform: uppercase;
	}
	.export-popover .panel-eyebrow:first-child {
		margin-top: 0;
	}
	.segmented {
		display: flex;
		gap: 4px;
		padding: 3px;
		border-radius: 8px;
		background: var(--surface);
	}
	.segmented button {
		flex: 1;
		height: 32px;
		border: 0;
		border-radius: 6px;
		background: transparent;
		color: var(--muted);
		font: inherit;
		font-size: 12px;
		cursor: pointer;
	}
	.segmented button.active {
		background: color-mix(in oklab, var(--accent) 26%, var(--surface));
		color: var(--foreground);
	}
	.resolution-grid {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 6px;
	}
	.resolution-grid button {
		display: flex;
		flex-direction: column;
		gap: 2px;
		align-items: center;
		justify-content: center;
		height: 56px;
		border: 1px solid transparent;
		border-radius: 9px;
		background: var(--surface);
		color: var(--muted);
		font: inherit;
		cursor: pointer;
	}
	.resolution-grid button strong {
		color: var(--foreground);
		font-size: 12px;
		font-weight: 600;
	}
	.resolution-grid button span {
		font-size: 10px;
	}
	.resolution-grid button.active {
		border-color: color-mix(in oklab, var(--accent) 65%, transparent);
		background: color-mix(in oklab, var(--accent) 20%, var(--surface));
	}
	.fps-row {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: 6px;
	}
	.fps-row button {
		height: 36px;
		border: 1px solid transparent;
		border-radius: 8px;
		background: var(--surface);
		color: var(--muted);
		font: inherit;
		font-size: 12px;
		cursor: pointer;
	}
	.fps-row button.active {
		border-color: color-mix(in oklab, var(--accent) 55%, transparent);
		color: var(--foreground);
	}
	.export-start {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 8px;
		width: 100%;
		height: 42px;
		margin-top: 16px;
		border: 0;
		border-radius: 9px;
		background: #0a84ff;
		color: #fff;
		font: inherit;
		font-size: 13px;
		font-weight: 500;
		cursor: pointer;
	}
	.export-start:disabled {
		opacity: 0.6;
		cursor: progress;
	}
	.export-error {
		margin: 12px 0 0;
		color: var(--danger);
		font-size: 11px;
		line-height: 1.5;
	}
	.export-done {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin-top: 12px;
		padding: 9px 11px;
		border-radius: 8px;
		background: color-mix(in oklab, var(--success) 14%, transparent);
		font-size: 11px;
	}
	.export-done button {
		border: 0;
		background: transparent;
		color: var(--accent);
		font: inherit;
		font-size: 11px;
		cursor: pointer;
	}
	.export-progress {
		margin-top: 16px;
	}
	.export-progress-track {
		height: 6px;
		overflow: hidden;
		border-radius: 999px;
		background: var(--surface);
	}
	.export-progress-track span {
		display: block;
		height: 100%;
		border-radius: 999px;
		background: #0a84ff;
		transition: width 160ms linear;
	}
	.export-progress-meta {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin-top: 8px;
		color: var(--muted);
		font-size: 11px;
		font-variant-numeric: tabular-nums;
	}
	.export-progress-meta button {
		border: 0;
		background: transparent;
		color: var(--danger);
		font: inherit;
		font-size: 11px;
		cursor: pointer;
	}
	.editor-window-controls {
		margin-left: 6px;
	}
	.editor-body {
		position: relative;
		display: flex;
		min-height: 0;
		flex: 1;
	}
	.tool-rail {
		display: flex;
		width: 56px;
		flex-shrink: 0;
		flex-direction: column;
		align-items: center;
		gap: 7px;
		padding-block: 14px 12px;
		border-right: 1px solid color-mix(in oklab, var(--border) 45%, transparent);
		background: var(--background-deep);
	}
	.rail-button {
		display: grid;
		place-items: center;
		width: 38px;
		height: 38px;
		border: 0;
		border-radius: 9px;
		background: transparent;
		color: var(--muted);
		cursor: pointer;
	}
	.rail-button:hover {
		color: var(--foreground);
	}
	.rail-button.active {
		background: color-mix(in oklab, var(--accent) 22%, var(--surface));
		color: #7db7ff;
	}
	.rail-spacer {
		flex: 1;
	}
	.preview-area {
		position: relative;
		display: flex;
		min-width: 0;
		flex: 1;
		flex-direction: column;
		background: #000;
	}
	.preview-toolbar {
		display: flex;
		align-items: center;
		justify-content: flex-end;
		gap: 12px;
		height: 48px;
		padding-inline: 22px;
	}
	.ratio-control {
		display: flex;
		align-items: center;
		gap: 6px;
		color: var(--muted);
		font-size: 12px;
	}
	.ratio-control select {
		height: 26px;
		padding-right: 4px;
		border: 0;
		background: transparent;
		color: var(--foreground);
		font: inherit;
		font-size: 12px;
		cursor: pointer;
	}
	.crop-button {
		display: flex;
		align-items: center;
		gap: 7px;
		height: 28px;
		padding-inline: 6px;
		border: 0;
		border-radius: 6px;
		background: transparent;
		color: var(--muted);
		font: inherit;
		font-size: 12px;
		cursor: pointer;
	}
	.crop-button:hover {
		color: var(--foreground);
	}
	.crop-button.active {
		background: var(--surface);
		color: var(--foreground);
	}
	.crop-anchor {
		position: relative;
	}
	.crop-popover {
		position: absolute;
		top: calc(100% + 8px);
		right: 0;
		z-index: 40;
		width: 250px;
		padding: 14px;
		border: 1px solid var(--separator);
		border-radius: 12px;
		background: var(--panel-deep);
		box-shadow: 0 20px 60px rgb(0 0 0 / 55%);
	}
	.crop-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin-bottom: 8px;
		font-size: 12px;
		font-weight: 600;
	}
	.crop-head button {
		border: 0;
		background: transparent;
		color: var(--accent);
		font: inherit;
		font-size: 10.5px;
		cursor: pointer;
	}
	.crop-slider {
		margin-top: 10px;
	}
	.toolbar-divider {
		width: 1px;
		height: 16px;
		background: var(--border);
	}
	.preview-center {
		display: flex;
		min-height: 0;
		flex: 1;
		align-items: center;
		justify-content: center;
		padding: 8px 32px 12px;
	}
	.preview-canvas {
		position: relative;
		width: min(100%, calc((100vh - 360px) * var(--ar)));
		max-height: calc(100vh - 360px);
		aspect-ratio: var(--ar);
		overflow: hidden;
		border-radius: 2px;
		background: #1b2a45;
	}
	.preview-canvas.no-background {
		background: #000;
	}
	.scene-wallpaper {
		position: absolute;
		inset: -30px;
	}
	.scene-wallpaper-video {
		width: calc(100% + 60px);
		height: calc(100% + 60px);
		object-fit: cover;
	}
	.scene-content {
		position: absolute;
		inset: 0;
		padding: var(--pad);
		transition: transform 180ms ease;
	}
	.video-frame {
		position: relative;
		width: 100%;
		height: 100%;
		overflow: hidden;
	}
	.video-crop {
		position: absolute;
		overflow: hidden;
	}
	.video-frame video {
		display: block;
		width: 100%;
		height: 100%;
		object-fit: contain;
		background: #000;
	}
	.video-frame .webcam-preview {
		height: auto;
	}
	.webcam-preview {
		position: absolute;
		z-index: 10;
		height: auto;
		aspect-ratio: 16 / 9;
		object-fit: cover;
		background: transparent;
		filter: drop-shadow(0 10px 24px rgb(0 0 0 / 40%));
		cursor: grab;
	}
	.webcam-preview.soft-blur {
		filter: drop-shadow(0 18px 44px rgb(0 0 0 / 55%)) saturate(1.04);
	}
	.annotation {
		position: absolute;
		display: grid;
		place-items: center;
		padding: 0;
		border: 1px solid transparent;
		background: transparent;
		font-family: inherit;
		line-height: 1.2;
		cursor: move;
	}
	.annotation.active {
		border: 1.5px dashed #5b9dff;
	}
	.text-annotation span {
		max-width: 100%;
		overflow-wrap: anywhere;
		text-shadow: 0 2px 10px rgb(0 0 0 / 55%);
	}
	.arrow-annotation {
		background: transparent !important;
	}
	.blur-annotation {
		-webkit-backdrop-filter: blur(8px);
		backdrop-filter: blur(8px);
	}
	.blur-label {
		color: rgb(255 255 255 / 80%);
		font-size: 10px;
		letter-spacing: 0.08em;
		text-transform: uppercase;
	}
	.image-annotation {
		gap: 4px;
		color: rgb(255 255 255 / 75%);
		font-size: 11px;
	}
	.image-annotation img {
		width: 100%;
		height: 100%;
		object-fit: contain;
		pointer-events: none;
	}
	.resize-handle {
		position: absolute;
		right: -4px;
		bottom: -4px;
		width: 8px;
		height: 8px;
		border: 1px solid #fff;
		border-radius: 50%;
		background: #5b9dff;
		cursor: nwse-resize;
	}
	.cursor-overlay {
		position: absolute;
		z-index: 12;
		transform: translate(-50%, -50%);
		pointer-events: none;
		contain: layout paint;
		transition: transform 80ms ease;
	}
	.cursor-overlay.invisible {
		visibility: hidden;
	}
	.cursor-overlay img {
		display: block;
		filter: drop-shadow(0 2px 4px rgb(0 0 0 / 45%));
	}
	.cursor-circle {
		display: block;
		border: 2px solid #fff;
		border-radius: 50%;
		background: rgb(10 132 255 / 40%);
		box-shadow: 0 0 0 1px rgb(0 0 0 / 40%);
	}
	.click-effect {
		position: absolute;
		top: 50%;
		left: 50%;
		width: 26px;
		height: 26px;
		border: 2px solid #fff;
		border-radius: 50%;
		opacity: 0.7;
		transform: translate(-50%, -50%);
	}
	.click-effect.burst {
		border-style: dashed;
	}
	.preview-caption {
		position: absolute;
		bottom: 6%;
		left: 50%;
		max-width: 82%;
		padding: 5px 12px;
		border-radius: 5px;
		background: rgb(0 0 0 / 62%);
		color: #fff;
		font-size: clamp(12px, 1.7vw, 26px);
		font-weight: 500;
		line-height: 1.3;
		text-align: center;
		transform: translateX(-50%);
	}
	.transport {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 16px;
		height: 58px;
		padding-inline: 24px;
		flex-shrink: 0;
	}
	.transport-group {
		display: flex;
		align-items: center;
		gap: 4px;
	}
	.transport-right {
		justify-content: flex-end;
		gap: 10px;
	}
	.transport-center {
		display: flex;
		align-items: center;
		gap: 8px;
	}
	.transport-button,
	.skip-button {
		display: grid;
		place-items: center;
		width: 32px;
		height: 32px;
		border: 0;
		border-radius: 7px;
		background: transparent;
		color: var(--muted);
		cursor: pointer;
	}
	.transport-button:hover,
	.skip-button:hover {
		background: var(--surface);
		color: var(--foreground);
	}
	.transport-button.active {
		color: var(--accent);
	}
	.add-button {
		display: flex;
		width: auto;
		gap: 6px;
		padding-inline: 8px;
		color: var(--foreground);
		font: inherit;
		font-size: 12px;
	}
	.add-anchor {
		position: relative;
	}
	.add-menu {
		position: absolute;
		bottom: calc(100% + 8px);
		left: 0;
		z-index: 60;
		display: flex;
		min-width: 160px;
		flex-direction: column;
		gap: 1px;
		padding: 5px;
		border: 1px solid var(--separator);
		border-radius: 10px;
		background: var(--panel-deep);
		box-shadow: 0 20px 50px rgb(0 0 0 / 55%);
	}
	.add-menu button {
		height: 30px;
		padding-inline: 10px;
		border: 0;
		border-radius: 6px;
		background: transparent;
		color: var(--foreground);
		font: inherit;
		font-size: 11.5px;
		text-align: left;
		cursor: pointer;
	}
	.add-menu button:hover {
		background: var(--surface);
	}
	.transport-time {
		min-width: 42px;
		color: var(--muted);
		font-size: 11px;
		font-variant-numeric: tabular-nums;
		text-align: center;
	}
	.play-button {
		display: grid;
		place-items: center;
		width: 42px;
		height: 42px;
		margin-inline: 4px;
		border: 0;
		border-radius: 50%;
		background: #fff;
		color: #000;
		cursor: pointer;
	}
	.speed-control {
		display: flex;
		align-items: center;
		gap: 8px;
		color: var(--muted);
		font-size: 11px;
	}
	.speed-control input {
		width: 92px;
		accent-color: var(--foreground);
	}
	.speed-control span {
		min-width: 30px;
		font-variant-numeric: tabular-nums;
	}
	.settings-panel {
		position: absolute;
		top: 14px;
		left: 70px;
		z-index: 20;
		display: flex;
		width: 328px;
		max-height: calc(100% - 28px);
		flex-direction: column;
		border: 1px solid color-mix(in oklab, var(--border) 60%, transparent);
		border-radius: 16px;
		background: rgb(12 12 12 / 97%);
		box-shadow: 0 30px 80px rgb(0 0 0 / 55%);
		backdrop-filter: blur(24px);
	}
	.panel-header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		padding: 18px 18px 12px;
	}
	.panel-header h2 {
		margin: 0;
		font-size: 14px;
		font-weight: 500;
	}
	.panel-hint {
		color: var(--muted);
		font-size: 10px;
	}
	.advanced-toggle,
	.switch-row {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		color: var(--muted);
		font-size: 11px;
		cursor: pointer;
	}
	.advanced-toggle input,
	.switch-row input,
	.settings-row input {
		position: absolute;
		opacity: 0;
		pointer-events: none;
	}
	.toggle-track {
		position: relative;
		display: inline-block;
		width: 28px;
		height: 16px;
		border-radius: 999px;
		background: var(--default);
		transition: background-color 120ms ease;
	}
	.toggle-track::after {
		position: absolute;
		top: 2px;
		left: 2px;
		width: 12px;
		height: 12px;
		border-radius: 50%;
		background: #fff;
		content: "";
		transition: transform 120ms ease;
	}
	input:checked + .toggle-track {
		background: #0a84ff;
	}
	input:checked + .toggle-track::after {
		transform: translateX(12px);
	}
	.panel-scroll {
		min-height: 0;
		overflow-y: auto;
		padding: 0 18px 18px;
	}
	.wallpaper-grid {
		display: grid;
		grid-template-columns: repeat(5, 1fr);
		gap: 6px;
		margin-top: 12px;
	}
	.wallpaper {
		aspect-ratio: 4 / 3;
		border: 2px solid transparent;
		border-radius: 6px;
		cursor: pointer;
	}
	.wallpaper.active {
		border-color: #5b9dff;
	}
	.video-wallpaper {
		overflow: hidden;
		padding: 0;
		background: #000;
	}
	.video-wallpaper video {
		display: block;
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
	.add-wallpaper {
		display: grid;
		place-items: center;
		border: 1px dashed var(--border);
		background: var(--surface);
		color: var(--muted);
	}
	.add-wallpaper:hover {
		color: var(--foreground);
		background: var(--default-hover);
	}
	.color-grid {
		display: grid;
		grid-template-columns: repeat(4, 1fr);
		gap: 8px;
		margin-top: 12px;
	}
	.color-tile {
		aspect-ratio: 1;
		border: 2px solid transparent;
		border-radius: 10px;
		cursor: pointer;
	}
	.color-tile.active {
		border-color: #0a84ff;
	}

	.slider-row {
		display: flex;
		flex-direction: column;
		gap: 7px;
		margin-top: 16px;
		color: var(--foreground);
		font-size: 11px;
	}
	.slider-row input {
		width: 100%;
		accent-color: #0a84ff;
	}
	.radius-row {
		padding-bottom: 6px;
	}
	.switch-row {
		justify-content: space-between;
		width: 100%;
		margin-top: 16px;
		padding-top: 12px;
		border-top: 1px solid var(--separator);
		color: var(--foreground);
		font-size: 11.5px;
	}
	.switch-row.compact {
		margin-top: 10px;
		padding-top: 0;
		border-top: 0;
	}
	.panel-block {
		margin-top: 18px;
		padding-top: 14px;
		border-top: 1px solid var(--separator);
	}
	.panel-block .panel-eyebrow {
		margin-top: 0;
	}
	.cursor-style-grid {
		display: grid;
		grid-template-columns: repeat(4, 1fr);
		gap: 8px;
		margin-top: 10px;
	}
	.cursor-style-grid button {
		display: grid;
		place-items: center;
		aspect-ratio: 1;
		border: 1px solid transparent;
		border-radius: 12px;
		background: var(--surface);
		color: var(--foreground);
		cursor: pointer;
	}
	.cursor-size-row {
		display: flex;
		align-items: center;
		gap: 10px;
		margin-top: 14px;
		color: var(--muted);
	}
	.cursor-size-row input {
		min-width: 0;
		flex: 1;
		accent-color: var(--accent);
	}
	.click-effect-grid {
		display: grid;
		grid-template-columns: repeat(4, 1fr);
		gap: 8px;
		margin-top: 8px;
	}
	.click-effect-grid button {
		display: grid;
		place-items: center;
		aspect-ratio: 1.25;
		border: 1px solid transparent;
		border-radius: 12px;
		background: var(--surface);
		color: var(--muted);
		cursor: pointer;
	}
	.click-effect-grid button.active {
		border-color: #5b9dff;
		background: color-mix(in oklab, var(--accent) 18%, var(--surface));
		color: var(--foreground);
	}
	.effect-dot {
		width: 16px;
		height: 16px;
		border-radius: 50%;
		background: currentColor;
	}
	.effect-ring {
		width: 22px;
		height: 22px;
		border: 2px solid currentColor;
		border-radius: 50%;
	}
	.effect-ring.burst {
		border-width: 1.5px;
		box-shadow: 0 0 0 4px color-mix(in oklab, currentColor 30%, transparent);
	}
	.effect-burst {
		position: relative;
		width: 20px;
		height: 20px;
		background:
			linear-gradient(currentColor, currentColor) center/2px 100% no-repeat,
			linear-gradient(currentColor, currentColor) center/100% 2px no-repeat,
			linear-gradient(45deg, transparent 46%, currentColor 46%, currentColor 54%, transparent 54%) center/100% 100% no-repeat,
			linear-gradient(-45deg, transparent 46%, currentColor 46%, currentColor 54%, transparent 54%) center/100% 100% no-repeat;
	}
	.cursor-style-grid button.active {
		border-color: #5b9dff;
		background: color-mix(in oklab, var(--accent) 22%, var(--surface));
	}
	.cursor-dot {
		width: 13px;
		height: 13px;
		border-radius: 50%;
		background: currentColor;
	}
	.webcam-position-grid {
		display: grid;
		width: 84px;
		grid-template-columns: repeat(3, 1fr);
		gap: 4px;
		margin: 4px 0 10px;
	}
	.webcam-position-grid button {
		aspect-ratio: 1;
		border: 1px solid var(--border);
		border-radius: 4px;
		background: transparent;
		cursor: pointer;
	}
	.webcam-position-grid button:hover,
	.webcam-position-grid button.active {
		border-color: #5b9dff;
		background: color-mix(in oklab, #5b9dff 22%, transparent);
	}
	.preset-row {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		margin: 10px 0;
	}
	.preset-row button {
		height: 26px;
		padding-inline: 12px;
		border: 1px solid var(--border);
		border-radius: 999px;
		background: transparent;
		color: var(--muted);
		font: inherit;
		font-size: 11px;
		cursor: pointer;
	}
	.preset-row button:hover {
		border-color: #5b9dff;
		color: var(--foreground);
	}
	.webcam-shape-row {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: 6px;
		margin: 8px 0 10px;
	}
	.webcam-shape-row button {
		height: 30px;
		border: 1px solid var(--border);
		border-radius: 7px;
		background: transparent;
		color: var(--muted);
		font: inherit;
		font-size: 11px;
		cursor: pointer;
	}
	.webcam-shape-row button.active {
		border-color: #5b9dff;
		background: color-mix(in oklab, #5b9dff 14%, transparent);
		color: var(--foreground);
	}
	.panel-empty-copy {
		margin: 12px 0 0;
		color: var(--muted);
		font-size: 11px;
		line-height: 1.55;
	}
	.primary-wide {
		width: 100%;
		height: 34px;
		margin-top: 12px;
		border: 0;
		border-radius: 8px;
		background: var(--accent);
		color: #fff;
		font: inherit;
		font-size: 12px;
		cursor: pointer;
	}
	.secondary-wide {
		width: 100%;
		height: 34px;
		margin-top: 6px;
		border: 1px solid var(--border);
		border-radius: 8px;
		background: var(--surface);
		color: var(--foreground);
		font: inherit;
		font-size: 12px;
		cursor: pointer;
	}
	.secondary-wide:hover {
		background: var(--default-hover);
	}
	.stack-list {
		display: flex;
		flex-direction: column;
		gap: 4px;
		margin-top: 8px;
	}
	.stack-list button {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		padding: 8px 10px;
		border: 1px solid transparent;
		border-radius: 8px;
		background: var(--surface);
		color: var(--foreground);
		font: inherit;
		font-size: 11px;
		text-align: left;
		cursor: pointer;
	}
	.stack-list button.active {
		border-color: #5b9dff;
	}
	.stack-list button span:first-child {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.stack-list button span:last-child {
		flex-shrink: 0;
		color: var(--muted);
		font-size: 10px;
	}
	.delete-wide {
		width: 100%;
		height: 34px;
		margin-top: 12px;
		border: 0;
		border-radius: 8px;
		background: color-mix(in oklab, var(--danger) 18%, var(--surface));
		color: #ff9b9b;
		font: inherit;
		font-size: 11.5px;
		cursor: pointer;
	}
	.webcam-empty {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 8px;
		margin-top: 12px;
		padding: 22px 16px;
		border: 1px solid var(--separator);
		border-radius: 14px;
		text-align: center;
	}
	.webcam-empty-icon {
		display: grid;
		place-items: center;
		width: 38px;
		height: 38px;
		border-radius: 10px;
		background: color-mix(in oklab, var(--accent) 18%, var(--surface));
		color: #7db7ff;
	}
	.webcam-empty strong {
		font-size: 12px;
		font-weight: 600;
	}
	.webcam-empty p {
		margin: 0;
		color: var(--muted);
		font-size: 11px;
		line-height: 1.5;
	}
	.webcam-empty button {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 7px;
		width: 100%;
		height: 34px;
		margin-top: 4px;
		border: 1px solid var(--border);
		border-radius: 9px;
		background: transparent;
		color: var(--foreground);
		font: inherit;
		font-size: 12px;
		cursor: pointer;
	}
	.webcam-empty button:hover:not(:disabled) {
		background: var(--surface);
	}
	.caption-preset-grid {
		display: grid;
		grid-template-columns: repeat(2, 1fr);
		gap: 8px;
		margin-top: 8px;
	}
	.caption-preset-grid button {
		position: relative;
		overflow: hidden;
		aspect-ratio: 1.45;
		padding: 0;
		border: 2px solid transparent;
		border-radius: 12px;
		background: #111114;
		cursor: pointer;
	}
	.caption-preset-grid button.active {
		border-color: #0a84ff;
	}
	.caption-preset-sample {
		position: absolute;
		top: 50%;
		left: 50%;
		padding: 4px 8px;
		border-radius: 4px;
		font-size: 11px;
		font-weight: 600;
		transform: translate(-50%, -50%);
	}
	.caption-size-row {
		display: flex;
		align-items: center;
		gap: 10px;
		margin-top: 14px;
		color: var(--muted);
	}
	.caption-size-row input {
		min-width: 0;
		flex: 1;
		accent-color: var(--accent);
	}
	.caption-size-small {
		font-size: 11px;
	}
	.caption-size-large {
		font-size: 18px;
	}
	.caption-export-row {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 6px;
		margin-top: 14px;
		padding-top: 12px;
		border-top: 1px solid var(--separator);
	}
	.caption-export-row button {
		height: 32px;
		border: 1px solid var(--border);
		border-radius: 8px;
		background: var(--surface);
		color: var(--foreground);
		font: inherit;
		font-size: 11px;
		cursor: pointer;
	}
	.caption-export-row button:hover:not(:disabled) {
		background: var(--default-hover);
	}
	.caption-export-row button:disabled {
		opacity: 0.55;
		cursor: progress;
	}
	.annotation-tabs {
		display: grid;
		grid-template-columns: repeat(4, 1fr);
		gap: 4px;
		margin-top: 4px;
		padding: 3px;
		border-radius: 8px;
		background: var(--surface);
	}
	.annotation-tabs button {
		height: 30px;
		border: 0;
		border-radius: 6px;
		background: transparent;
		color: var(--muted);
		font: inherit;
		font-size: 10.5px;
		cursor: pointer;
	}
	.annotation-tabs button.active {
		background: color-mix(in oklab, var(--accent) 26%, var(--surface));
		color: var(--foreground);
	}
	.field {
		display: flex;
		flex: 1;
		min-width: 0;
		flex-direction: column;
		gap: 5px;
		color: var(--muted);
		font-size: 10.5px;
	}
	.field-row {
		display: flex;
		gap: 8px;
		margin-top: 10px;
	}
	.field input,
	.field select,
	.field textarea,
	.panel-block textarea {
		width: 100%;
		box-sizing: border-box;
		border: 1px solid var(--border);
		border-radius: 7px;
		background: var(--surface);
		color: var(--foreground);
		font: inherit;
		font-size: 11.5px;
	}
	.field input,
	.field select {
		height: 30px;
		padding-inline: 8px;
	}
	.field textarea,
	.panel-block textarea {
		min-height: 64px;
		padding: 7px 9px;
		resize: vertical;
	}
	.field input[type="color"] {
		padding: 2px;
	}
	.format-row {
		display: flex;
		gap: 4px;
		margin-top: 10px;
	}
	.format-row button {
		width: 30px;
		height: 28px;
		border: 1px solid transparent;
		border-radius: 6px;
		background: var(--surface);
		color: var(--foreground);
		font: inherit;
		font-size: 12px;
		cursor: pointer;
	}
	.format-row button:nth-child(2) {
		font-style: italic;
	}
	.format-row button:nth-child(3) {
		text-decoration: underline;
	}
	.format-row button.active {
		border-color: #5b9dff;
		background: color-mix(in oklab, var(--accent) 24%, var(--surface));
	}
	.timeline {
		height: 172px;
		flex-shrink: 0;
		border-top: 1px solid color-mix(in oklab, var(--border) 55%, transparent);
		background: var(--background-deep);
	}
	.timeline-ruler {
		position: relative;
		height: 100%;
		overflow-x: auto;
		overflow-y: hidden;
	}
	.timeline-scroll {
		height: 100%;
	}
	.timeline-content {
		position: relative;
		height: 100%;
		padding-top: 26px;
	}
	.timeline-ticks {
		position: absolute;
		top: 6px;
		left: 0;
		right: 0;
		height: 18px;
	}
	.timeline-ticks span {
		position: absolute;
		color: var(--muted);
		font-size: 9px;
		font-variant-numeric: tabular-nums;
		transform: translateX(-50%);
	}
	.timeline-clip {
		position: relative;
		height: 58px;
		margin-inline: 0;
		overflow: hidden;
		border: 1px solid #3f6ea8;
		border-radius: 4px;
		background: #22324d;
	}
	.timeline-clip::after {
		position: absolute;
		inset: 0;
		background: linear-gradient(180deg, rgb(10 20 35 / 18%), rgb(10 20 35 / 42%));
		content: "";
		pointer-events: none;
	}
	.trim-shade {
		position: absolute;
		top: 0;
		bottom: 0;
		background: rgb(0 0 0 / 56%);
		pointer-events: none;
	}
	.trim-shade.start {
		left: 0;
		border-radius: 5px 0 0 5px;
	}
	.trim-shade.end {
		right: 0;
		border-radius: 0 5px 5px 0;
	}
	.split-line {
		position: absolute;
		top: 0;
		bottom: 0;
		width: 1px;
		background: rgb(255 255 255 / 55%);
	}
	.trim-handle {
		position: absolute;
		top: -1px;
		bottom: -1px;
		width: 8px;
		padding: 0;
		border: 1px solid #cbd5e1;
		border-radius: 3px;
		background: #f8fafc;
		transform: translateX(-50%);
		cursor: ew-resize;
	}
	.timeline-lane {
		position: relative;
		height: 22px;
		margin-top: 5px;
	}
	.lane-chip {
		position: absolute;
		top: 3px;
		height: 17px;
		padding: 0 7px;
		overflow: hidden;
		border: 0;
		border-radius: 4px;
		font: inherit;
		font-size: 9px;
		line-height: 17px;
		text-align: left;
		text-overflow: ellipsis;
		white-space: nowrap;
		cursor: pointer;
	}
	.annotation-chip {
		background: #c8b273;
		color: #1b1608;
	}
	.caption-chip {
		background: #2f6b57;
		color: #eafff7;
	}
	.zoom-chip {
		display: flex;
		align-items: center;
		border: 1px solid #2f6fb5;
		border-radius: 8px;
		background: #0f2c52;
		color: #cfe4ff;
	}
	.zoom-chip::before {
		display: block;
		width: 11px;
		height: 11px;
		margin-inline: 7px 4px;
		border: 1.4px solid currentColor;
		border-radius: 50%;
		box-shadow: 7px 7px 0 -4.6px currentColor;
		content: "";
		flex-shrink: 0;
	}
	.zoom-chip-label {
		overflow: hidden;
		padding-inline: 7px;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.zoom-edge {
		position: absolute;
		top: 0;
		bottom: 0;
		width: 7px;
		border-radius: 3px;
		background: #e8f0ff;
		cursor: ew-resize;
	}
	.zoom-edge.start {
		left: -2px;
	}
	.zoom-edge.end {
		right: -2px;
	}
	.lane-chip.active {
		outline: 1.5px solid #fff;
	}
	.playhead-line {
		position: absolute;
		top: 24px;
		bottom: 0;
		width: 1.5px;
		background: #ff3b30;
		pointer-events: none;
	}
	.playhead-cap {
		position: absolute;
		top: 18px;
		z-index: 6;
		width: 13px;
		height: 13px;
		border-radius: 50%;
		background: #ff3b30;
		transform: translateX(-50%);
		cursor: ew-resize;
		touch-action: none;
	}
	.playhead-cap.scrubbing,
	.playhead-line.scrubbing {
		background: #ff6259;
	}
	.playhead-cap:focus-visible {
		outline: 2px solid #fff;
		outline-offset: 2px;
	}

	/* Modals */
	.modal-backdrop {
		position: fixed;
		inset: 0;
		z-index: 100;
		display: grid;
		place-items: center;
		background: rgb(0 0 0 / 42%);
		backdrop-filter: blur(10px);
	}
	.settings-modal {
		display: flex;
		width: min(900px, calc(100vw - 80px));
		height: min(720px, calc(100vh - 100px));
		overflow: hidden;
		border: 1px solid rgb(255 255 255 / 8%);
		border-radius: 16px;
		background: var(--dialog-background);
		box-shadow: 0 24px 64px rgb(0 0 0 / 28%);
	}
	.settings-nav {
		position: relative;
		display: flex;
		width: 214px;
		flex-shrink: 0;
		flex-direction: column;
		gap: 3px;
		padding: 58px 14px 16px;
		border-right: 1px solid color-mix(in oklab, var(--border) 60%, transparent);
	}
	.modal-close {
		position: absolute;
		top: 14px;
		left: 16px;
		width: 28px;
		height: 28px;
		border: 1px solid var(--border);
		border-radius: 50%;
		background: var(--surface);
		color: var(--foreground);
		font: inherit;
		font-size: 16px;
		line-height: 1;
		cursor: pointer;
	}
	.settings-nav button:not(.modal-close) {
		display: flex;
		align-items: center;
		gap: 10px;
		height: 36px;
		padding-inline: 12px;
		border: 0;
		border-radius: 8px;
		background: transparent;
		color: var(--muted);
		font: inherit;
		font-size: 12.5px;
		text-align: left;
		cursor: pointer;
	}
	.settings-nav button.active:not(.modal-close),
	.settings-nav button:hover:not(.modal-close) {
		background: var(--surface);
		color: var(--foreground);
	}
	.settings-content {
		min-width: 0;
		flex: 1;
		overflow-y: auto;
		padding: 30px 34px 40px;
	}
	.settings-content h2 {
		margin: 0 0 20px;
		font-size: 22px;
		font-weight: 600;
		letter-spacing: -0.02em;
	}
	.settings-content h3 {
		margin: 22px 0 10px;
		font-size: 12px;
		font-weight: 600;
	}
	.settings-lead {
		margin: -12px 0 16px;
		color: var(--muted);
		font-size: 11.5px;
	}
	.settings-permissions {
		margin-bottom: 14px;
	}
	.settings-permissions-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin-bottom: 4px;
	}
	.settings-permissions-head strong {
		font-size: 12px;
		font-weight: 600;
	}
	.settings-permissions-head button {
		border: 0;
		background: transparent;
		color: var(--accent);
		font: inherit;
		font-size: 12px;
		cursor: pointer;
	}
	.settings-permissions p {
		margin: 0 0 6px;
		color: var(--muted);
		font-size: 11.5px;
	}
	.settings-muted {
		color: color-mix(in oklab, var(--muted) 82%, transparent);
	}
	.permission-state {
		color: var(--success);
		font-size: 11.5px;
	}
	.row-actions {
		display: flex;
		flex-direction: row;
		gap: 6px;
	}
	.folder-dialog {
		display: flex;
		width: min(420px, calc(100vw - 60px));
		flex-direction: column;
		gap: 10px;
		padding: 22px;
		border: 1px solid var(--separator);
		border-radius: 14px;
		background: var(--dialog-background);
		box-shadow: 0 24px 64px rgb(0 0 0 / 28%);
	}
	.folder-dialog h3 {
		margin: 0;
		font-size: 16px;
		font-weight: 600;
	}
	.folder-dialog p {
		margin: 0;
		color: var(--muted);
		font-size: 11.5px;
		line-height: 1.5;
	}
	.folder-dialog input {
		height: 34px;
		padding-inline: 10px;
		border: 1px solid var(--border);
		border-radius: 8px;
		background: var(--surface);
		color: var(--foreground);
		font: inherit;
		font-size: 12.5px;
		outline: none;
	}
	.folder-dialog input:focus {
		border-color: var(--accent);
	}
	.folder-dialog-actions {
		display: flex;
		justify-content: flex-end;
		gap: 8px;
		margin-top: 4px;
	}
	.settings-static {
		color: var(--muted);
		font-size: 11px;
	}
	.motion-preset-grid {
		display: grid;
		gap: 10px;
	}
	.motion-thumb {
		position: relative;
		display: block;
		width: 100%;
		height: 54px;
		margin-bottom: 6px;
		overflow: hidden;
		border-radius: 8px;
		background: #0b1220;
	}
	.motion-thumb::before {
		position: absolute;
		top: 50%;
		left: 50%;
		width: 46%;
		height: 56%;
		border: 1px solid #3b4a63;
		border-radius: 4px;
		background: #0e2547;
		content: "";
		transform: translate(-50%, -50%);
	}
	.motion-thumb i {
		position: absolute;
		top: 58%;
		left: 62%;
		width: 0;
		height: 0;
		border-top: 5px solid transparent;
		border-bottom: 5px solid transparent;
		border-left: 8px solid #fff;
		transform: rotate(-18deg);
	}
	.motion-thumb.cinematic i {
		left: 34%;
		transform: rotate(12deg);
	}
	.motion-preset-grid button {
		display: flex;
		flex-direction: column;
		gap: 4px;
		padding: 12px;
		border: 1px solid var(--border);
		border-radius: 10px;
		background: var(--background);
		color: var(--foreground);
		font: inherit;
		text-align: left;
		cursor: pointer;
	}
	.motion-preset-grid button.active {
		border-color: color-mix(in oklab, var(--accent) 60%, transparent);
		background: color-mix(in oklab, var(--accent) 14%, var(--background));
	}
	.motion-preset-grid strong {
		font-size: 11.5px;
		font-weight: 600;
	}
	.motion-preset-grid span {
		color: var(--muted);
		font-size: 10px;
		line-height: 1.4;
	}
	.settings-card {
		margin-bottom: 10px;
		padding: 14px 16px;
		border-radius: 12px;
		background: #141416;
	}
	.settings-card-head {
		margin-bottom: 10px;
		font-size: 11.5px;
		font-weight: 600;
	}
	.appearance-options {
		display: flex;
		justify-content: flex-end;
		gap: 12px;
	}
	.appearance-tile {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 7px;
		border: 0;
		background: transparent;
		color: var(--muted);
		font: inherit;
		font-size: 11px;
		cursor: pointer;
	}
	.appearance-tile.active {
		color: var(--foreground);
	}
	.appearance-preview {
		position: relative;
		display: block;
		width: 84px;
		height: 56px;
		overflow: hidden;
		border: 2px solid transparent;
		border-radius: 8px;
		background: var(--surface);
	}
	.appearance-preview img {
		display: block;
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
	.appearance-preview.system .system-light {
		position: absolute;
		inset: 0;
		clip-path: inset(0 50% 0 0);
	}
	.appearance-tile.active .appearance-preview {
		border-color: #0a84ff;
	}
	.row-card {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 16px;
	}
	.row-card div {
		display: flex;
		flex-direction: column;
		gap: 3px;
	}
	.row-card strong {
		font-size: 12px;
		font-weight: 500;
	}
	.row-card span {
		color: var(--muted);
		font-size: 10.5px;
	}
	.row-card button {
		height: 30px;
		padding-inline: 12px;
		border: 0;
		border-radius: 7px;
		background: var(--surface);
		color: var(--foreground);
		font: inherit;
		font-size: 11px;
		cursor: pointer;
	}
	.row-card select {
		min-width: 110px;
		border: 0;
		border-radius: 7px;
		background: var(--surface);
		color: var(--foreground);
		font: inherit;
		font-size: 11px;
	}
	.list-card {
		padding: 0;
		overflow: hidden;
	}
	.settings-row {
		position: relative;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 14px;
		padding: 13px 16px;
		border-bottom: 1px solid var(--separator);
		cursor: pointer;
	}
	.settings-row:last-child {
		border-bottom: 0;
	}
	.settings-row span:first-child {
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	.settings-row strong {
		font-size: 12px;
		font-weight: 500;
	}
	.settings-row em {
		color: var(--muted);
		font-size: 10.5px;
		font-style: normal;
	}
	.shortcut-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 10px 16px;
		border-bottom: 1px solid var(--separator);
		font-size: 11.5px;
	}
	.shortcut-row:last-child {
		border-bottom: 0;
	}
	.shortcut-row kbd {
		padding: 3px 7px;
		border: 1px solid var(--border);
		border-radius: 5px;
		background: var(--surface);
		color: var(--muted);
		font-family: inherit;
		font-size: 10px;
	}
	.shortcuts-popover {
		width: min(420px, calc(100vw - 60px));
		padding: 22px;
		border: 1px solid var(--separator);
		border-radius: 14px;
		background: var(--dialog-background);
		box-shadow: 0 30px 90px rgb(0 0 0 / 60%);
	}
	.shortcuts-popover h3 {
		margin: 0 0 12px;
		font-size: 15px;
		font-weight: 500;
	}
	input[type="range"] {
		appearance: none;
		height: 6px;
		border-radius: 999px;
		background: linear-gradient(
			to right,
			#0b84ff 0 var(--fill, 50%),
			#46464a var(--fill, 50%) 100%
		);
		outline: none;
	}
	input[type="range"]::-webkit-slider-thumb {
		appearance: none;
		width: 16px;
		height: 16px;
		border: 0;
		border-radius: 50%;
		background: #fff;
		box-shadow: 0 1px 3px rgb(0 0 0 / 45%);
		cursor: pointer;
	}
	input[type="range"]::-moz-range-thumb {
		width: 16px;
		height: 16px;
		border: 0;
		border-radius: 50%;
		background: #fff;
	}
	.cursor-style-grid button[data-style="small"] img {
		width: 16px;
		height: 16px;
	}
	.cursor-style-grid button[data-style="bold"] img {
		transform: scale(1.08);
		filter: drop-shadow(0.6px 0 0 currentColor) drop-shadow(-0.6px 0 0 currentColor);
	}
	.cursor-style-grid button[data-style="pointerOutline"] img {
		filter: drop-shadow(0 0 1px #fff) drop-shadow(0 0 1px #fff);
	}
</style>
