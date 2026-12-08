<script lang="ts">
	import { onMount } from "svelte";
	import Icon from "../lib/Icon.svelte";
	import { listInputDevices, type InputDevice } from "../lib/devices";
	import { reloadSettings, settings, updateSettings } from "../lib/settings.svelte";
	import { WEBCAM_SHAPES, webcamClipPath } from "../lib/webcam";
	import {
		getAudioLevel,
		getSelectedSource,
		hideWindow,
		isTauri,
		listAudioInputs,
		onCountdownCancelled,
		onRecordingFinished,
		onSelectedSource,
		onStopRecording,
		openWindow,
		saveWebcam,
		setHudInteractiveRegions,
		setRecordingPaused,
		startMicrophoneMonitor,
		startRecording,
		stopMicrophoneMonitor,
		stopRecording as stopNativeRecording,
		type HudRegion,
		type SourceSelection,
	} from "../lib/bridge";

	type Popover = "mic" | "cam" | "countdown" | null;

	const DEVICE_FALLBACK: InputDevice[] = [];
	const CAMERA_FALLBACK: InputDevice[] = [];
	const COUNTDOWN_OPTIONS = [0, 3, 5, 10];

	let popover = $state<Popover>(null);
	let selectedSource = $state<SourceSelection | null>(null);
	let microphoneEnabled = $state(settings.microphone);
	let systemAudioEnabled = $state(settings.systemAudio);
	let webcamEnabled = $state(settings.camera);
	const countdownDelay = $derived(settings.countdown);
	let micDevices = $state<InputDevice[]>(DEVICE_FALLBACK);
	let cameraDevices = $state<InputDevice[]>(CAMERA_FALLBACK);
	let microphonesLoading = $state(false);
	let camerasLoading = $state(false);
	let selectedMic = $state("default");
	let selectedCamera = $state("default");
	let barEl = $state<HTMLElement | null>(null);
	let barOffset = $state(loadBarOffset());
	let barDrag: {
		startX: number;
		startY: number;
		offsetX: number;
		offsetY: number;
	} | null = null;

	let recording = $state(false);
	let paused = $state(false);
	let finalizing = $state(false);
	let discarding = $state(false);
	let recordingError = $state<string | null>(null);
	let elapsed = $state(0);
	let starting = $state(false);
	let startTimer: ReturnType<typeof setTimeout> | null = null;
	let recordTimer: ReturnType<typeof setInterval> | null = null;
	let errorTimer: ReturnType<typeof setTimeout> | null = null;
	let webcamStream = $state<MediaStream | null>(null);
	let webcamPreview = $state<HTMLVideoElement | null>(null);
	let webcamRecorder: MediaRecorder | null = null;
	let webcamChunks: Blob[] = [];
	let micLevel = $state(0);
	let levelTimer: ReturnType<typeof setInterval> | null = null;
	let webcamPosition = $state({ x: settings.webcamX, y: settings.webcamY });
	let webcamDrag: { grabX: number; grabY: number } | null = null;

	const timerText = $derived(
		`${String(Math.floor(elapsed / 60)).padStart(2, "0")}:${String(elapsed % 60).padStart(2, "0")}`,
	);
	const sourceLabel = $derived(selectedSource?.name ?? "Pick source");
	const micLabel = $derived(
		micDevices.find((device) => device.deviceId === selectedMic)?.label ?? "Default microphone",
	);
	const cameraLabel = $derived(
		cameraDevices.find((device) => device.deviceId === selectedCamera)?.label ?? "Default camera",
	);

	function setDelay(value: number) {
		updateSettings({ countdown: value });
		popover = null;
	}

	function startLevelPolling() {
		if (levelTimer) return;
		levelTimer = setInterval(() => {
			void getAudioLevel()
				.then((value) => {
					micLevel = value;
				})
				.catch(() => undefined);
		}, 80);
	}

	function stopLevelPolling() {
		if (levelTimer) clearInterval(levelTimer);
		levelTimer = null;
		micLevel = 0;
	}

	async function startMicMonitor() {
		if (!isTauri()) return;
		const name = micDevices.find((device) => device.deviceId === selectedMic)?.label ?? null;
		await startMicrophoneMonitor(name).catch(() => undefined);
		startLevelPolling();
	}

	async function stopMicMonitor() {
		stopLevelPolling();
		if (isTauri()) await stopMicrophoneMonitor().catch(() => undefined);
	}

	function loadBarOffset() {
		try {
			const raw = localStorage.getItem("recordly.hud.offset");
			if (!raw) return { x: 0, y: 0 };
			const value = JSON.parse(raw) as { x?: number; y?: number };
			return {
				x: Number.isFinite(value.x) ? Number(value.x) : 0,
				y: Number.isFinite(value.y) ? Number(value.y) : 0,
			};
		} catch {
			return { x: 0, y: 0 };
		}
	}

	function beginBarDrag(event: PointerEvent) {
		if (event.button !== 0) return;
		const target = event.target as HTMLElement | null;
		if (target?.closest("button, input, select, textarea, a")) return;
		barDrag = {
			startX: event.clientX,
			startY: event.clientY,
			offsetX: barOffset.x,
			offsetY: barOffset.y,
		};
		(event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId);
		reportRegions();
	}

	function beginWebcamDrag(event: PointerEvent) {
		if (event.button !== 0) return;
		event.stopPropagation();
		webcamDrag = {
			grabX: event.clientX - webcamPosition.x * window.innerWidth,
			grabY: event.clientY - webcamPosition.y * window.innerHeight,
		};
		(event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId);
		reportRegions();
	}

	function moveWebcamDrag(event: PointerEvent) {
		if (!webcamDrag) return;
		webcamPosition = {
			x: Math.max(0.03, Math.min(0.97, (event.clientX - webcamDrag.grabX) / window.innerWidth)),
			y: Math.max(0.05, Math.min(0.95, (event.clientY - webcamDrag.grabY) / window.innerHeight)),
		};
	}

	function finishWebcamDrag() {
		if (!webcamDrag) return;
		webcamDrag = null;
		updateSettings({ webcamX: webcamPosition.x, webcamY: webcamPosition.y });
		reportRegions();
	}

	function moveBar(event: PointerEvent) {
		if (!barDrag) return;
		const rect = barEl?.getBoundingClientRect();
		if (!rect) return;
		const maxX = Math.max(0, (window.innerWidth - rect.width) / 2 - 8);
		const maxUp = Math.max(0, window.innerHeight - rect.height - 32);
		const x = Math.max(-maxX, Math.min(maxX, barDrag.offsetX + event.clientX - barDrag.startX));
		const y = Math.max(-maxUp, Math.min(0, barDrag.offsetY + event.clientY - barDrag.startY));
		barOffset = { x, y };
	}

	function finishBarDrag() {
		if (!barDrag) return;
		barDrag = null;
		localStorage.setItem("recordly.hud.offset", JSON.stringify(barOffset));
		reportRegions();
	}

	async function loadMicrophones() {
		microphonesLoading = true;
		try {
			let devices: InputDevice[] = [];
			if (isTauri()) {
				const native = await listAudioInputs().catch(() => []);
				devices = native.map((device) => ({
					deviceId: device.name,
					label: device.name,
					groupId: "",
				}));
			}
			if (devices.length === 0) devices = await listInputDevices("audioinput", false);
			if (devices.length > 0) {
				micDevices = devices;
				const preferred = settings.microphoneName;
				const match = preferred
					? devices.find((device) => device.label === preferred)
					: undefined;
				if (match) selectedMic = match.deviceId;
				else if (!devices.some((device) => device.deviceId === selectedMic)) {
					selectedMic = devices[0].deviceId;
				}
			}
		} finally {
			microphonesLoading = false;
		}
	}

	async function loadCameras(requestLabels = false) {
		camerasLoading = true;
		try {
			const devices = await listInputDevices("videoinput", requestLabels);
			if (devices.length > 0) {
				cameraDevices = devices;
				const preferred = settings.cameraName;
				const match = preferred
					? devices.find((device) => device.label === preferred)
					: undefined;
				if (match) selectedCamera = match.deviceId;
				else if (!devices.some((device) => device.deviceId === selectedCamera)) {
					selectedCamera = devices[0].deviceId;
				}
			}
		} finally {
			camerasLoading = false;
		}
	}

	function togglePopover(next: Exclude<Popover, null>) {
		popover = popover === next ? null : next;
		if (popover === "mic") void loadMicrophones();
		if (popover === "cam") void loadCameras(true);
	}

	async function openWebcamStream() {
		if (!webcamEnabled) return;
		if (webcamStream) {
			const currentId = webcamStream.getVideoTracks()[0]?.getSettings().deviceId;
			if (!selectedCamera || selectedCamera === "default" || currentId === selectedCamera) {
				return;
			}
			for (const track of webcamStream.getTracks()) track.stop();
			webcamStream = null;
		}
		try {
			webcamStream = await navigator.mediaDevices.getUserMedia({
				video:
					selectedCamera && selectedCamera !== "default"
						? { deviceId: { exact: selectedCamera } }
						: true,
				audio: false,
			});
		} catch (error) {
			showRecordingError(
				`Camera could not start: ${error instanceof Error ? error.message : String(error)}`,
			);
		}
	}

	async function startWebcamCapture() {
		if (!webcamEnabled) return;
		await openWebcamStream();
		if (!webcamStream) return;
		const mime = MediaRecorder.isTypeSupported("video/webm;codecs=vp9")
			? "video/webm;codecs=vp9"
			: "video/webm";
		webcamChunks = [];
		webcamRecorder = new MediaRecorder(webcamStream, { mimeType: mime });
		webcamRecorder.ondataavailable = (event) => {
			if (event.data.size > 0) webcamChunks.push(event.data);
		};
		webcamRecorder.start(1000);
	}

	async function stopWebcamRecorder() {
		if (webcamRecorder && webcamRecorder.state !== "inactive") {
			const recorder = webcamRecorder;
			await new Promise<void>((resolve) => {
				recorder.onstop = () => resolve();
				recorder.stop();
			});
		}
		webcamRecorder = null;
	}

	async function releaseWebcam() {
		await stopWebcamRecorder();
		for (const track of webcamStream?.getTracks() ?? []) track.stop();
		webcamStream = null;
	}

	async function saveWebcamSidecar(path: string) {
		if (webcamChunks.length === 0) return;
		const blob = new Blob(webcamChunks, { type: "video/webm" });
		const bytes = new Uint8Array(await blob.arrayBuffer());
		let binary = "";
		const chunk = 0x8000;
		for (let index = 0; index < bytes.length; index += chunk) {
			binary += String.fromCharCode(...bytes.subarray(index, index + chunk));
		}
		webcamChunks = [];
		await saveWebcam(path, btoa(binary)).catch(() => undefined);
	}

	function startRecordingFlow() {
		if (starting || recording) return;
		if (!selectedSource) {
			void pickSource();
			return;
		}
		if (startTimer) clearTimeout(startTimer);
		startTimer = null;
		starting = true;
		recordingError = null;
		finalizing = false;
		const begin = async () => {
			startTimer = null;
			if (!isTauri()) {
				starting = false;
				recording = true;
				paused = false;
				elapsed = 0;
				recordTimer = setInterval(() => {
					if (!paused) elapsed += 1;
				}, 1000);
				return;
			}
			try {
				await stopMicMonitor();
				await startWebcamCapture();
				await startRecording(
					selectedSource!.id,
					selectedSource!.name,
					{
						microphone: microphoneEnabled,
						systemAudio: systemAudioEnabled,
						microphoneName: microphoneEnabled
							? (micDevices.find((device) => device.deviceId === selectedMic)?.label ?? null)
							: null,
					},
					{
						frameRate: settings.frameRate,
						bitrate: settings.bitrateMbps * 1_000_000,
						captureCursor: settings.captureCursor,
						excludeHud: settings.hideControlsFromCapture,
					},
				);
				starting = false;
				recording = true;
				paused = false;
				elapsed = 0;
				recordTimer = setInterval(() => {
					if (!paused) elapsed += 1;
				}, 1000);
				if (microphoneEnabled) startLevelPolling();
			} catch (error) {
				starting = false;
				recording = false;
				void stopWebcamRecorder();
				if (microphoneEnabled) void startMicMonitor();
				console.error("Could not start recording", error);
			}
		};
		if (countdownDelay > 0) {
			void openWindow("countdown", { seconds: countdownDelay }).catch(() => undefined);
			startTimer = setTimeout(() => void begin(), countdownDelay * 1000);
		} else {
			void begin();
		}
	}

	function stopRecording() {
		finishRecording(false);
	}

	function discardRecording() {
		finishRecording(true);
	}

	function finishRecording(shouldDiscard: boolean) {
		if (!recording || finalizing) return;
		if (startTimer) clearTimeout(startTimer);
		startTimer = null;
		starting = false;
		paused = false;
		finalizing = true;
		discarding = shouldDiscard;
		recordingError = null;
		if (recordTimer) clearInterval(recordTimer);
		recordTimer = null;
		if (isTauri()) {
			void stopNativeRecording(shouldDiscard).catch((error) => {
				finalizing = false;
				discarding = false;
				resetRecordingUi();
				showRecordingError(error instanceof Error ? error.message : String(error));
			});
		} else {
			resetRecordingUi();
		}
	}

	function showRecordingError(message: string) {
		recordingError = message;
		if (errorTimer) clearTimeout(errorTimer);
		errorTimer = setTimeout(() => {
			recordingError = null;
			errorTimer = null;
		}, 6000);
	}

	function resetRecordingUi() {
		recording = false;
		paused = false;
		finalizing = false;
		discarding = false;
		stopLevelPolling();
		if (recordTimer) clearInterval(recordTimer);
		recordTimer = null;
		elapsed = 0;
		if (microphoneEnabled) void startMicMonitor();
	}

	function togglePause() {
		paused = !paused;
		if (webcamRecorder) {
			if (paused && webcamRecorder.state === "recording") webcamRecorder.pause();
			else if (!paused && webcamRecorder.state === "paused") webcamRecorder.resume();
		}
		if (isTauri()) {
			void setRecordingPaused(paused).catch(() => undefined);
		}
	}

	async function pickSource() {
		popover = null;
		try {
			await openWindow("source-selector");
		} catch {
			// The source selector is unavailable in the renderer-only preview.
		}
	}

	async function openHome() {
		try {
			await openWindow("editor");
		} catch {
			// The editor is a separate window in the packaged app.
		}
	}

	function hideHud() {
		if (isTauri()) {
			void hideWindow("hud-overlay");
		} else {
			window.close();
		}
	}

	function reportRegions() {
		if (!isTauri()) return;
		const regions: HudRegion[] = [];
		// Popovers and active drags need the whole overlay interactive, otherwise
		// the click-through region cuts the pointer off mid-drag.
		if (popover || barDrag || webcamDrag) {
			regions.push({
				x: 0,
				y: 0,
				width: window.innerWidth,
				height: window.innerHeight,
			});
		} else {
			for (const element of document.querySelectorAll<HTMLElement>("[data-hud-interactive]")) {
				const rect = element.getBoundingClientRect();
				if (rect.width > 0 && rect.height > 0) {
					regions.push({ x: rect.left, y: rect.top, width: rect.width, height: rect.height });
				}
			}
		}
		void setHudInteractiveRegions(regions).catch(() => undefined);
	}

	onMount(() => {
		let unlistenSource: (() => void) | undefined;
		let unlistenStop: (() => void) | undefined;
		let unlistenCountdown: (() => void) | undefined;
		let unlistenFinished: (() => void) | undefined;
		if (isTauri()) {
			void getSelectedSource()
				.then((source) => {
					selectedSource = source;
				})
				.catch(() => undefined);
			void onSelectedSource((event) => {
				selectedSource = event.payload;
			}).then((unlisten) => {
				unlistenSource = unlisten;
			});
			void onStopRecording(() => stopRecording()).then((unlisten) => {
				unlistenStop = unlisten;
			});
			void onCountdownCancelled(() => {
				if (startTimer) clearTimeout(startTimer);
				startTimer = null;
				starting = false;
			}).then((unlisten) => {
				unlistenCountdown = unlisten;
			});
			void onRecordingFinished((event) => {
				const path = event.payload.path;
				const wasDiscarding = discarding;
				if (event.payload.error) {
					showRecordingError(event.payload.error);
				}
				void (async () => {
					await stopWebcamRecorder();
					if (!wasDiscarding && path) await saveWebcamSidecar(path);
					if (!wasDiscarding && !event.payload.error) {
						await openWindow("editor").catch(() => undefined);
					}
				})();
				resetRecordingUi();
			}).then((unlisten) => {
				unlistenFinished = unlisten;
			});
		}

		void Promise.all([loadMicrophones(), loadCameras()]).then(() => {
			if (microphoneEnabled) void startMicMonitor();
			if (webcamEnabled) void openWebcamStream();
		});
		const onDeviceChange = () => {
			void loadMicrophones();
			void loadCameras();
		};
		navigator.mediaDevices?.addEventListener("devicechange", onDeviceChange);

		const onKey = (event: KeyboardEvent) => {
			if (event.key === "Escape") popover = null;
		};
		window.addEventListener("keydown", onKey);

		window.addEventListener("pointermove", moveBar);
		window.addEventListener("pointermove", moveWebcamDrag);
		window.addEventListener("pointerup", finishBarDrag);
		window.addEventListener("pointerup", finishWebcamDrag);
		window.addEventListener("pointercancel", finishWebcamDrag);
		const onStorage = (event: StorageEvent) => {
			if (event.key === "recordly.hud.offset") barOffset = loadBarOffset();
			if (event.key === "recordly.settings.v1") {
				reloadSettings();
				microphoneEnabled = settings.microphone;
				systemAudioEnabled = settings.systemAudio;
				webcamEnabled = settings.camera;
				if (microphoneEnabled) void startMicMonitor();
				else void stopMicMonitor();
				if (webcamEnabled) void openWebcamStream();
				else void releaseWebcam();
			}
		};
		window.addEventListener("storage", onStorage);

		const regionTimer = setInterval(reportRegions, 250);
		reportRegions();

		return () => {
			window.removeEventListener("keydown", onKey);
			window.removeEventListener("pointermove", moveBar);
			window.removeEventListener("pointermove", moveWebcamDrag);
			window.removeEventListener("pointerup", finishBarDrag);
			window.removeEventListener("pointerup", finishWebcamDrag);
			window.removeEventListener("pointercancel", finishWebcamDrag);
			window.removeEventListener("storage", onStorage);
			clearInterval(regionTimer);
			if (startTimer) clearTimeout(startTimer);
			if (recordTimer) clearInterval(recordTimer);
			if (levelTimer) clearInterval(levelTimer);
			if (errorTimer) clearTimeout(errorTimer);
			void stopMicMonitor();
			void releaseWebcam();
			navigator.mediaDevices?.removeEventListener("devicechange", onDeviceChange);
			unlistenSource?.();
			unlistenStop?.();
			unlistenCountdown?.();
			unlistenFinished?.();
		};
	});

	$effect(() => {
		// Popovers change the interactive area immediately.
		void popover;
		const frame = requestAnimationFrame(reportRegions);
		return () => cancelAnimationFrame(frame);
	});

	$effect(() => {
		const stream = webcamStream;
		if (webcamPreview && stream) {
			webcamPreview.srcObject = stream;
			void webcamPreview.play().catch(() => undefined);
		}
	});
</script>

<div class="hud-root">
	<div
		class="hud-column"
		bind:this={barEl}
		style={`transform:translate(${barOffset.x}px, ${barOffset.y}px);`}
	>
		{#if popover === "mic"}
			<div class="hud-popover hud-popover-start" data-hud-interactive>
				<button
					class="hud-row"
					type="button"
					data-selected={systemAudioEnabled}
					onclick={() => {
						systemAudioEnabled = !systemAudioEnabled;
						updateSettings({ systemAudio: systemAudioEnabled });
					}}
				>
					<Icon name="volumeLoud" size={16} weight={systemAudioEnabled ? "fill" : "regular"} />
					<span>Computer audio</span>
				</button>
				<div class="hud-label">Microphone</div>
				{#if !microphoneEnabled}
					<p class="hud-note">Select a microphone to enable</p>
				{/if}
				{#each micDevices as device (device.deviceId)}
					{@const active = microphoneEnabled && selectedMic === device.deviceId}
					<button
						class="hud-row hud-device-row"
						type="button"
						data-selected={active}
						onclick={() => {
							microphoneEnabled = true;
							selectedMic = device.deviceId;
							updateSettings({ microphone: true, microphoneName: device.label });
							popover = null;
							void startMicMonitor();
						}}
					>
						<Icon name={active ? "microphone" : "microphoneSlash"} size={16} weight={active ? "fill" : "regular"} />
						<span class="hud-device-label">{device.label}</span>
						<span class="hud-device-meter" aria-hidden="true">
							<span style={`width:${active ? Math.max(6, micLevel) : 34}%`}></span>
						</span>
					</button>
				{/each}
				{#if microphonesLoading}
					<p class="hud-note">Loading microphones…</p>
				{:else if micDevices.length === 0}
					<p class="hud-note">No microphones found</p>
				{/if}
			</div>
		{:else if popover === "cam"}
			<div class="hud-popover hud-popover-start" data-hud-interactive>
				<div class="hud-label">Webcam</div>
				{#if webcamEnabled}
					<button
						class="hud-row"
						type="button"
						onclick={() => {
							webcamEnabled = false;
							updateSettings({ camera: false });
							popover = null;
							void releaseWebcam();
						}}
					>
						<Icon name="videocamera" size={16} />
						<span>Turn Off Webcam</span>
					</button>
					<button
						class="hud-row"
						type="button"
						data-selected={settings.webcamPreviewHidden}
						onclick={() => updateSettings({ webcamPreviewHidden: !settings.webcamPreviewHidden })}
					>
						<svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M2 13c3-6 6 4 9-2s6 3 9-3" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" /></svg>
						<span>Hide Floating Preview</span>
					</button>
				{/if}
				<div class="hud-roundness-row" data-hud-interactive>
					<span>Webcam Roundness</span>
					<em>{Math.round(settings.webcamRoundness)}%</em>
				</div>
				<label class="hud-roundness" data-hud-interactive>
					<span class="sr-only">Webcam roundness</span>
					<input type="range" min="0" max="100" step="1" value={settings.webcamRoundness} oninput={(event) => updateSettings({ webcamRoundness: Number(event.currentTarget.value) })} />
				</label>
				<div class="hud-shape-row" data-hud-interactive>
					{#each WEBCAM_SHAPES as item (item.id)}
						<button class:active={settings.webcamShape === item.id} type="button" onclick={() => updateSettings({ webcamShape: item.id })}>{item.label}</button>
					{/each}
				</div>
				{#if !webcamEnabled}
					<p class="hud-note">Select a webcam to enable</p>
				{/if}
				{#each cameraDevices as device (device.deviceId)}
					<button
						class="hud-row"
						type="button"
						data-selected={webcamEnabled && selectedCamera === device.deviceId}
						onclick={() => {
							webcamEnabled = true;
							selectedCamera = device.deviceId;
							updateSettings({ camera: true, cameraName: device.label });
							popover = null;
							if (!recording) void openWebcamStream();
						}}
					>
						<Icon name="videocamera" size={16} weight={webcamEnabled ? "fill" : "regular"} />
						<span class="hud-device-label">{device.label}</span>
					</button>
				{/each}
				{#if camerasLoading}
					<p class="hud-note">Loading cameras…</p>
				{:else if cameraDevices.length === 0}
					<p class="hud-note">No cameras found</p>
				{/if}
			</div>
		{:else if popover === "countdown"}
			<div class="hud-popover hud-popover-center" data-hud-interactive>
				<div class="hud-label">Countdown delay</div>
				{#each COUNTDOWN_OPTIONS as delay (delay)}
					<button
						class="hud-row"
						type="button"
						data-selected={countdownDelay === delay}
						onclick={() => setDelay(delay)}
					>
						<svg viewBox="0 0 24 24" width="16" height="16" fill="none" aria-hidden="true">
							<circle cx="12" cy="14" r="8.5" stroke="currentColor" stroke-width="1.5" />
							<path
								d="M10 2h4M12 2v3.5M18.5 7.5 20 6"
								stroke="currentColor"
								stroke-width="1.5"
								stroke-linecap="round"
							/>
							<text
								x="12"
								y="14"
								fill="currentColor"
								font-size="9"
								font-weight="600"
								text-anchor="middle"
								dominant-baseline="central">{delay}</text
							>
						</svg>
						<span>{delay === 0 ? "No delay" : `${delay} sec`}</span>
					</button>
				{/each}
			</div>
		{/if}

		{#if recordingError}
			<div class="hud-error" data-hud-interactive role="alert">{recordingError}</div>
		{/if}

		<div
			class="hud-bar launch-theme"
			data-hud-interactive
			onpointerdown={beginBarDrag}
			tabindex="0"
			data-recording-state={finalizing
				? "finalizing"
				: recording
					? paused
						? "paused"
						: "recording"
					: "idle"}
			role="toolbar"
			aria-label="Recording controls"
		>
			{#if finalizing}
				<div class="hud-controls hud-finalizing">
					<span class="hud-spinner" aria-hidden="true"></span>
					<span>{discarding ? "Discarding recording…" : "Finishing recording…"}</span>
				</div>
			{:else if recording}
				<div class="hud-controls">
					<button class="launch-icon-button hud-action" type="button" aria-label="Stop recording" onclick={stopRecording}>
						<span class="hud-stop" aria-hidden="true"></span>
					</button>
					<div class="hud-timer" role="timer" aria-live="off">
						{timerText.replace(/^0(?=\d:)/, "")}
					</div>
					{#if microphoneEnabled}
						<span class="hud-meter hud-meter-compact" aria-hidden="true" title="Microphone level"><span style={`width:${micLevel}%`}></span></span>
					{/if}
					<span class="hud-divider" aria-hidden="true"></span>
					<button
						class="launch-icon-button hud-action"
						type="button"
						aria-label={paused ? "Resume" : "Pause"}
						onclick={togglePause}
					>
						<Icon name={paused ? "play" : "pause"} size={18} weight="fill" />
					</button>
					<button class="launch-icon-button hud-action" type="button" aria-label="Discard recording" onclick={discardRecording}>
						<Icon name="trash" size={18} />
					</button>
				</div>
			{:else}
				<div class="hud-controls">
					<span class="hud-grip" role="presentation" title="Drag recording controls · double-click to reset" onpointerdown={beginBarDrag} ondblclick={() => { barOffset = { x: 0, y: 0 }; localStorage.removeItem("recordly.hud.offset"); }}>
						<i></i><i></i><i></i><i></i><i></i><i></i>
					</span>
					<button
						class="hud-record"
						type="button"
						aria-label="Start recording"
						disabled={starting}
						onclick={startRecordingFlow}
					>
						<span class="hud-record-dot" aria-hidden="true"></span>
					</button>

					<button
						class="hud-source"
						type="button"
						aria-label="Choose recording source"
						title={selectedSource?.name ?? "Choose recording source"}
						onclick={() => void pickSource()}
					>
						<Icon name="monitor" size={18} />
						<span>{sourceLabel}</span>
					</button>

					<span class="hud-divider" aria-hidden="true"></span>

					<button
						class="launch-icon-button hud-action"
						type="button"
						aria-label="Audio settings"
						title={microphoneEnabled ? micLabel : "Audio settings"}
						data-active={microphoneEnabled || systemAudioEnabled}
						onclick={() => togglePopover("mic")}
					>
						<Icon
							name={
								microphoneEnabled
									? "microphone"
									: systemAudioEnabled
										? "volumeLoud"
										: "microphoneSlash"
							}
							size={18}
							weight={microphoneEnabled ? "fill" : "regular"}
						/>
					</button>

					{#if microphoneEnabled}
						<span class="hud-meter hud-meter-compact" aria-hidden="true" title="Microphone level"><span style={`width:${micLevel}%`}></span></span>
					{/if}

					<button
						class="launch-icon-button hud-action"
						type="button"
						aria-label="Camera settings"
						title={webcamEnabled ? cameraLabel : "Camera settings"}
						data-active={webcamEnabled}
						onclick={() => togglePopover("cam")}
					>
						<Icon
							name={webcamEnabled ? "videocamera" : "videocameraOff"}
							size={18}
							weight={webcamEnabled ? "fill" : "regular"}
						/>
					</button>

					<button
						class="launch-icon-button hud-action"
						type="button"
						aria-label="Countdown delay"
						title="Countdown delay"
						data-active={countdownDelay > 0}
						onclick={() => togglePopover("countdown")}
					>
						<svg viewBox="0 0 24 24" width="18" height="18" fill="none" aria-hidden="true">
							<circle cx="12" cy="14" r="8.5" stroke="currentColor" stroke-width="1.5" />
							<path
								d="M10 2h4M12 2v3.5M18.5 7.5 20 6"
								stroke="currentColor"
								stroke-width="1.5"
								stroke-linecap="round"
							/>
							{#if countdownDelay > 0}
								<text
									x="12"
									y="14"
									fill="currentColor"
									font-size="9"
									font-weight="600"
									text-anchor="middle"
									dominant-baseline="central">{countdownDelay}</text
								>
							{/if}
						</svg>
					</button>

					<span class="hud-divider" aria-hidden="true"></span>

					<button
						class="launch-icon-button hud-action"
						type="button"
						aria-label="Home"
						title="Home"
						onclick={() => void openHome()}
					>
						<Icon name="home" size={18} weight="fill" />
					</button>

					<button
						class="launch-icon-button hud-action"
						type="button"
						aria-label="Hide HUD"
						title="Hide HUD"
						onclick={hideHud}
					>
						<Icon name="close" size={18} />
					</button>
				</div>
			{/if}
		</div>
	</div>
	{#if webcamStream && !settings.webcamPreviewHidden}
		<!-- svelte-ignore a11y_media_has_caption -->
		<video
			class="hud-webcam"
			bind:this={webcamPreview}
			autoplay
			muted
			playsinline
			data-hud-interactive
			title="Drag to move the camera preview"
			style={`left:${webcamPosition.x * 100}%;top:${webcamPosition.y * 100}%;aspect-ratio:${settings.webcamShape === "rectangle" ? "16 / 9" : "1"};transform:translate(-50%,-50%) scaleX(-1);clip-path:${webcamClipPath(settings.webcamRoundness, 224, settings.webcamShape === "rectangle" ? 126 : 224, settings.webcamShape)};`}
			onpointerdown={beginWebcamDrag}
		></video>
	{/if}
</div>

<style>
	.hud-root {
		display: flex;
		align-items: flex-end;
		justify-content: center;
		width: 100%;
		height: 100vh;
		padding-bottom: 24px;
		box-sizing: border-box;
		overflow: visible;
		background: transparent;
		pointer-events: none;
	}

	.hud-column {
		position: relative;
		display: flex;
		flex-direction: column;
		align-items: center;
		overflow: visible;
		padding: 8px;
		pointer-events: none;
	}

	.hud-bar {
		position: relative;
		display: flex;
		align-items: center;
		width: max-content;
		max-width: min(1200px, calc(100vw - 32px));
		padding: 8px 14px;
		border: 1px solid var(--separator);
		border-radius: 999px;
		background: var(--surface);
		box-shadow: 0 2px 8px rgb(0 0 0 / 10%);
		color: var(--foreground);
		pointer-events: auto;
		cursor: grab;
		user-select: none;
	}

	.hud-bar[data-recording-state="paused"] {
		border-color: var(--warning);
	}

	.hud-grip {
		display: grid;
		grid-template-columns: repeat(2, 2px);
		grid-template-rows: repeat(3, 2px);
		gap: 2px;
		padding: 4px;
		opacity: 0.45;
		cursor: grab;
	}

	.hud-grip i {
		display: block;
		width: 2px;
		height: 2px;
		border-radius: 50%;
		background: currentColor;
	}

	.hud-webcam {
		position: fixed;
		z-index: 2;
		width: 224px;
		aspect-ratio: 16 / 9;
		object-fit: cover;
		background: transparent;
		filter: drop-shadow(0 12px 28px rgb(0 0 0 / 45%));
		pointer-events: auto;
		cursor: grab;
		touch-action: none;
	}
	.hud-webcam:active {
		cursor: grabbing;
	}

	.hud-controls {
		display: flex;
		align-items: center;
		gap: 8px;
		height: 36px;
		white-space: nowrap;
	}

	.hud-record {
		display: grid;
		place-items: center;
		width: 36px;
		min-width: 36px;
		height: 36px;
		padding: 0;
		border: 0;
		border-radius: 50%;
		background: var(--danger);
		color: #fff;
		cursor: pointer;
		transition: filter 120ms ease;
	}

	.hud-record:hover {
		filter: brightness(1.08);
	}

	.hud-record:disabled {
		opacity: 0.6;
		cursor: wait;
	}

	.hud-record-dot {
		width: 14px;
		height: 14px;
		border-radius: 50%;
		background: #fff;
	}

	.hud-source {
		display: flex;
		align-items: center;
		gap: 8px;
		width: 120px;
		max-width: 120px;
		height: 36px;
		padding: 0 8px;
		border: 0;
		border-radius: var(--radius-lg);
		background: transparent;
		color: var(--foreground);
		font-family: inherit;
		font-size: 13px;
		font-weight: 500;
		cursor: pointer;
	}

	.hud-source:hover {
		background: var(--default-hover);
	}

	.hud-source > span {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.hud-action {
		width: 36px;
		min-width: 36px;
		height: 36px;
	}

	.hud-divider {
		width: 1px;
		height: 24px;
		margin: 0 2px;
		background: var(--separator);
	}

	.hud-stop {
		display: block;
		width: 15px;
		height: 15px;
		border-radius: 3px;
		background: var(--danger);
	}

	.hud-timer {
		min-width: 56px;
		padding-inline: 2px;
		color: var(--danger);
		font-size: 16px;
		font-weight: 600;
		font-variant-numeric: tabular-nums;
		text-align: center;
	}

	.hud-meter {
		position: relative;
		overflow: hidden;
		width: 100%;
		height: 4px;
		margin: 2px 0 6px;
		border-radius: 999px;
		background: color-mix(in oklab, var(--muted) 22%, transparent);
	}
	.hud-meter > span {
		display: block;
		height: 100%;
		border-radius: inherit;
		background: linear-gradient(90deg, var(--success), var(--warning) 80%, var(--danger));
		transition: width 80ms linear;
	}
	.hud-meter-compact {
		width: 42px;
		height: 4px;
		margin: 0;
	}

	.hud-popover {
		position: absolute;
		bottom: calc(100% + 2px);
		z-index: 5;
		min-width: 250px;
		max-width: 300px;
		padding: 6px;
		border: 1px solid var(--separator);
		border-radius: 14px;
		background: var(--overlay);
		box-shadow: 0 12px 32px rgb(0 0 0 / 32%);
		color: var(--foreground);
		pointer-events: auto;
	}

	.hud-error {
		max-width: 360px;
		margin-bottom: 8px;
		padding: 8px 12px;
		border: 1px solid color-mix(in oklab, var(--danger) 35%, transparent);
		border-radius: 10px;
		background: color-mix(in oklab, var(--danger) 14%, var(--surface));
		color: var(--foreground);
		font-size: 12px;
		line-height: 1.45;
		pointer-events: auto;
	}

	.hud-finalizing {
		gap: 10px;
		padding-inline: 8px;
		color: var(--muted);
		font-size: 13px;
	}

	.hud-spinner {
		width: 16px;
		height: 16px;
		border: 2px solid var(--separator);
		border-top-color: var(--accent);
		border-radius: 50%;
		animation: hud-spin 800ms linear infinite;
	}

	@keyframes hud-spin {
		to {
			transform: rotate(360deg);
		}
	}

	.hud-popover-start {
		left: 24px;
	}

	.hud-popover-center {
		left: 50%;
		transform: translateX(-50%);
	}

	.hud-label {
		padding: 6px 10px 4px;
		color: var(--muted);
		font-size: 9px;
		font-weight: 600;
		letter-spacing: 0.08em;
		text-transform: uppercase;
	}

	.hud-shape-row {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: 4px;
		padding: 2px 6px 6px;
	}
	.hud-shape-row button {
		height: 26px;
		border: 1px solid var(--separator);
		border-radius: 7px;
		background: transparent;
		color: var(--muted);
		font: inherit;
		font-size: 10.5px;
		cursor: pointer;
	}
	.hud-shape-row button.active {
		border-color: var(--accent);
		background: var(--accent-soft);
		color: var(--foreground);
	}
	.hud-roundness-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 10px 10px 2px;
		color: var(--muted);
		font-size: 11px;
	}
	.hud-roundness-row em {
		color: var(--foreground);
		font-style: normal;
		font-variant-numeric: tabular-nums;
	}
	.hud-roundness {
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 0 10px 6px;
		color: var(--muted);
		font-size: 10.5px;
	}
	.hud-roundness input {
		min-width: 0;
		flex: 1;
		accent-color: var(--accent);
	}
	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}
	.hud-device-meter {
		display: block;
		width: 26px;
		height: 3px;
		flex-shrink: 0;
		overflow: hidden;
		border-radius: 999px;
		background: color-mix(in oklab, var(--muted) 35%, transparent);
	}
	.hud-device-meter > span {
		display: block;
		height: 100%;
		border-radius: inherit;
		background: var(--accent);
		transition: width 90ms linear;
	}

	.hud-note {
		margin: 0;
		padding: 2px 10px 6px;
		color: var(--muted);
		font-size: 12px;
	}

	.hud-row {
		display: flex;
		width: 100%;
		align-items: center;
		gap: 8px;
		min-height: 34px;
		padding: 6px 10px;
		border: 0;
		border-radius: 8px;
		background: transparent;
		color: var(--foreground);
		font-family: inherit;
		font-size: 13px;
		text-align: left;
		cursor: pointer;
	}

	.hud-row:hover {
		background: var(--default-hover);
	}

	.hud-row[data-selected="true"] {
		background: color-mix(in oklab, var(--accent) 24%, transparent);
		color: var(--accent);
	}

	.hud-row:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: -2px;
	}

	.hud-device-row {
		font-size: 12px;
	}

	.hud-device-label {
		min-width: 0;
		flex: 1;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	@media (prefers-reduced-motion: reduce) {
		.hud-record {
			transition: none;
		}
	}
</style>
