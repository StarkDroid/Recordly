<script lang="ts">
	import { onMount } from "svelte";
	import { convertFileSrc } from "@tauri-apps/api/core";
	import { getCurrentWindow } from "@tauri-apps/api/window";
	import mark from "../assets/brand/recordly-mark.svg";
	import Icon from "../lib/Icon.svelte";
	import {
		deleteRecording,
		exportRecording,
		isTauri,
		listRecordings,
		loadProject,
		revealRecording,
		saveProject,
		type RecordingEntry,
	} from "../lib/bridge";
	import { getWindowType } from "../lib/windowType";

	type OverlayKind = "annotation" | "caption";
	interface TextOverlay {
		id: string;
		kind: OverlayKind;
		start: number;
		end: number;
		text: string;
		x: number;
		y: number;
		size: number;
		color: string;
	}
	interface ProjectState {
		version: number;
		trimStart: number;
		trimEnd: number;
		splits: number[];
		overlays: TextOverlay[];
	}

	const windowType = getWindowType();
	const tauriWindow = (() => {
		if (!isTauri()) return null;
		try {
			return getCurrentWindow();
		} catch {
			return null;
		}
	})();

	let maximized = $state(false);
	let view = $state<"home" | "editor">("home");
	let recordings = $state<RecordingEntry[]>([]);
	let selected = $state<RecordingEntry | null>(null);
	let loading = $state(true);
	let error = $state<string | null>(null);
	let video = $state<HTMLVideoElement | null>(null);
	let trackEl = $state<HTMLDivElement | null>(null);
	let playing = $state(false);
	let currentTime = $state(0);
	let duration = $state(0);
	let tool = $state<"media" | "scene" | "annotations" | "captions">("media");
	let project = $state<ProjectState>(emptyProject());
	let selectedOverlay = $state<string | null>(null);
	let undoStack = $state<string[]>([]);
	let redoStack = $state<string[]>([]);
	let saveTimer: ReturnType<typeof setTimeout> | null = null;
	let drag: "start" | "end" | null = null;
	let exportOpen = $state(false);
	let exporting = $state(false);
	let exportFormat = $state<"mp4" | "gif">("mp4");
	let exportScale = $state("source");
	let exportFps = $state("60");
	let exportError = $state<string | null>(null);
	let exportedPath = $state<string | null>(null);

	const trimStartPct = $derived(duration > 0 ? (project.trimStart / duration) * 100 : 0);
	const trimEndPct = $derived(duration > 0 ? (project.trimEnd / duration) * 100 : 100);
	const playheadPct = $derived(duration > 0 ? (currentTime / duration) * 100 : 0);
	const visibleOverlays = $derived(
		project.overlays.filter(
			(overlay) => currentTime >= overlay.start && currentTime <= overlay.end,
		),
	);
	const activeOverlay = $derived(
		project.overlays.find((overlay) => overlay.id === selectedOverlay) ?? null,
	);

	function emptyProject(end = 0): ProjectState {
		return { version: 1, trimStart: 0, trimEnd: end, splits: [], overlays: [] };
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
		const move = (event: PointerEvent) => updateDrag(event);
		const up = () => finishDrag();
		window.addEventListener("pointermove", move);
		window.addEventListener("pointerup", up);
		return () => {
			window.removeEventListener("pointermove", move);
			window.removeEventListener("pointerup", up);
			if (saveTimer) clearTimeout(saveTimer);
		};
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

	function assetUrl(path: string) {
		return isTauri() ? convertFileSrc(path) : path;
	}

	async function openRecording(entry: RecordingEntry) {
		selected = entry;
		view = "editor";
		currentTime = 0;
		duration = 0;
		playing = false;
		project = emptyProject();
		undoStack = [];
		redoStack = [];
		selectedOverlay = null;
		exportOpen = false;
		exportError = null;
		exportedPath = null;
		tool = "media";
		try {
			const saved = isTauri() ? await loadProject(entry.path) : null;
			if (saved && typeof saved === "object") {
				project = { ...emptyProject(), ...(saved as ProjectState) };
			}
		} catch {
			// Keep an empty project if the sidecar is unreadable.
		}
	}

	function backHome() {
		if (video) video.pause();
		playing = false;
		view = "home";
	}

	function togglePlayback() {
		if (!video) return;
		if (video.paused) {
			if (video.currentTime < project.trimStart || video.currentTime >= project.trimEnd) {
				video.currentTime = project.trimStart;
			}
			void video.play();
		} else {
			video.pause();
		}
	}

	function seek(event: Event) {
		if (!video) return;
		const value = Number((event.currentTarget as HTMLInputElement).value);
		video.currentTime = value;
		currentTime = value;
	}

	function onTimeUpdate() {
		if (!video) return;
		currentTime = video.currentTime;
		if (!video.paused && currentTime >= project.trimEnd) {
			video.pause();
			video.currentTime = project.trimStart;
			currentTime = project.trimStart;
		}
	}

	function scheduleSave() {
		if (!selected || !isTauri()) return;
		if (saveTimer) clearTimeout(saveTimer);
		saveTimer = setTimeout(() => {
			void saveProject(selected!.path, project).catch(() => undefined);
		}, 400);
	}

	function commit(mutate: (next: ProjectState) => void) {
		const before = JSON.stringify(project);
		const next = JSON.parse(before) as ProjectState;
		mutate(next);
		undoStack = [...undoStack.slice(-50), before];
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

	function setTrim(kind: "start" | "end", value: number) {
		commit((next) => {
			if (kind === "start") next.trimStart = Math.max(0, Math.min(value, next.trimEnd - 0.1));
			else next.trimEnd = Math.min(duration, Math.max(value, next.trimStart + 0.1));
		});
	}

	function beginDrag(kind: "start" | "end", event: PointerEvent) {
		event.stopPropagation();
		undoStack = [...undoStack.slice(-50), JSON.stringify(project)];
		redoStack = [];
		drag = kind;
		(event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId);
	}

	function updateDrag(event: PointerEvent) {
		if (!drag || !trackEl || duration <= 0) return;
		const rect = trackEl.getBoundingClientRect();
		const time = Math.max(
			0,
			Math.min(duration, ((event.clientX - rect.left) / Math.max(1, rect.width)) * duration),
		);
		project = {
			...project,
			trimStart: drag === "start" ? Math.min(time, project.trimEnd - 0.1) : project.trimStart,
			trimEnd: drag === "end" ? Math.max(time, project.trimStart + 0.1) : project.trimEnd,
		};
	}

	function finishDrag() {
		if (!drag) return;
		drag = null;
		scheduleSave();
	}

	function seekFromTrack(event: MouseEvent) {
		if (!trackEl || duration <= 0 || !video) return;
		const rect = trackEl.getBoundingClientRect();
		const time = Math.max(
			0,
			Math.min(duration, ((event.clientX - rect.left) / Math.max(1, rect.width)) * duration),
		);
		video.currentTime = time;
		currentTime = time;
	}

	function splitAtPlayhead() {
		const time = currentTime;
		if (time <= project.trimStart + 0.05 || time >= project.trimEnd - 0.05) return;
		commit((next) => {
			if (!next.splits.some((split) => Math.abs(split - time) < 0.05)) {
				next.splits = [...next.splits, time].sort((a, b) => a - b);
			}
		});
	}

	function addOverlay(kind: OverlayKind) {
		const start = Math.max(project.trimStart, Math.min(currentTime, project.trimEnd - 0.5));
		const overlay: TextOverlay = {
			id: `${kind}-${Date.now()}`,
			kind,
			start,
			end: Math.min(project.trimEnd, start + 3),
			text: kind === "caption" ? "Caption" : "Text",
			x: kind === "caption" ? 0.5 : 0.5,
			y: kind === "caption" ? 0.86 : 0.42,
			size: kind === "caption" ? 30 : 44,
			color: "#ffffff",
		};
		commit((next) => {
			next.overlays = [...next.overlays, overlay];
		});
		selectedOverlay = overlay.id;
	}

	function updateOverlay(id: string, patch: Partial<TextOverlay>) {
		commit((next) => {
			next.overlays = next.overlays.map((overlay) =>
				overlay.id === id ? { ...overlay, ...patch } : overlay,
			);
		});
	}

	function removeOverlay(id: string) {
		commit((next) => {
			next.overlays = next.overlays.filter((overlay) => overlay.id !== id);
		});
		if (selectedOverlay === id) selectedOverlay = null;
	}

	async function startExport() {
		if (!selected || exporting) return;
		exporting = true;
		exportError = null;
		exportedPath = null;
		const extension = exportFormat;
		const output = selected.path.replace(/\.mp4$/i, `-edited.${extension}`);
		const dims =
			exportScale === "1080"
				? { width: 1920, height: 1080 }
				: exportScale === "720"
					? { width: 1280, height: 720 }
					: {};
		try {
			exportedPath = await exportRecording({
				input: selected.path,
				output,
				trimStart: project.trimStart,
				trimEnd: project.trimEnd,
				format: exportFormat,
				fps: Number(exportFps),
				overlays: project.overlays,
				...dims,
			});
		} catch (cause) {
			exportError = cause instanceof Error ? cause.message : String(cause);
		} finally {
			exporting = false;
		}
	}

	function formatTime(seconds: number) {
		if (!Number.isFinite(seconds)) return "0:00";
		const whole = Math.max(0, Math.floor(seconds));
		return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
	}

	function formatDate(ms: number) {
		if (!ms) return "";
		return new Date(ms).toLocaleString(undefined, {
			dateStyle: "medium",
			timeStyle: "short",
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
		} catch (cause) {
			error = cause instanceof Error ? cause.message : String(cause);
		}
	}

	async function minimize() {
		await tauriWindow?.minimize();
	}

	async function toggleMaximize() {
		await tauriWindow?.toggleMaximize();
		maximized = (await tauriWindow?.isMaximized()) ?? false;
	}

	async function close() {
		await tauriWindow?.close();
	}
</script>

<svelte:head>
	<title>Recordly</title>
</svelte:head>

<div class="editor-shell">
	<header class="titlebar" data-tauri-drag-region>
		<div class="flex items-center gap-2.5" data-tauri-drag-region>
			<img src={mark} alt="" class="size-[18px]" draggable="false" />
			<span class="text-[13px] font-medium tracking-[-0.01em] text-foreground/90">Recordly</span>
			<span class="rounded-full border border-border/70 px-2 py-0.5 text-[10px] font-medium tracking-[0.08em] text-muted uppercase">
				{windowType}
			</span>
		</div>
		<div class="flex items-center gap-0.5">
			<button class="window-control" type="button" aria-label="Minimize" onclick={minimize}>
				<svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
					<path d="M2 5h6" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" />
				</svg>
			</button>
			<button class="window-control" type="button" aria-label={maximized ? "Restore" : "Maximize"} onclick={toggleMaximize}>
				{#if maximized}
					<svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
						<rect x="2.2" y="3.2" width="4.6" height="4.6" rx="1" fill="none" stroke="currentColor" stroke-width="1.1" />
						<path d="M3.6 3.2V2.4c0-.5.4-.9.9-.9h3.1c.5 0 .9.4.9.9v3.1c0 .5-.4.9-.9.9h-.8" fill="none" stroke="currentColor" stroke-width="1.1" />
					</svg>
				{:else}
					<svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
						<rect x="2.2" y="2.2" width="5.6" height="5.6" rx="1" fill="none" stroke="currentColor" stroke-width="1.2" />
					</svg>
				{/if}
			</button>
			<button class="window-control" type="button" aria-label="Close" data-close="true" onclick={close}>
				<svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
					<path d="m2.6 2.6 4.8 4.8M7.4 2.6 2.6 7.4" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" />
				</svg>
			</button>
		</div>
	</header>

	{#if view === "home"}
		<main class="editor-home">
			<div class="home-header">
				<div>
					<p class="eyebrow">Library</p>
					<h1>Projects</h1>
					<p class="home-copy">Recordings from the HUD appear here. Open one to review and edit.</p>
				</div>
				<button class="launch-button" type="button" onclick={refresh}>Refresh</button>
			</div>

			{#if error}
				<p class="home-error" role="alert">{error}</p>
			{/if}

			{#if loading}
				<p class="home-status">Loading recordings…</p>
			{:else if recordings.length === 0}
				<div class="home-empty">
					<div class="empty-mark"><img src={mark} alt="" /></div>
					<h2>No recordings yet</h2>
					<p>Use the Recordly HUD to capture a screen or window. The MP4 and thumbnail will appear here.</p>
				</div>
			{:else}
				<div class="recording-grid">
					{#each recordings as entry (entry.path)}
						<div class="recording-card">
							<button class="recording-open" type="button" onclick={() => void openRecording(entry)}>
								<span class="recording-thumb">
									{#if entry.thumbnail}
										<img src={assetUrl(entry.thumbnail)} alt="" />
									{:else}
										<span class="thumb-fallback"><Icon name="monitor" size={26} /></span>
									{/if}
								</span>
								<span class="recording-meta">
									<span class="recording-name">{entry.name}</span>
									<span class="recording-sub">{formatDate(entry.createdAtMs)} · {formatSize(entry.sizeBytes)}</span>
								</span>
							</button>
							<div class="recording-actions">
								<button class="launch-button" type="button" onclick={() => revealRecording(entry.path)}>Reveal</button>
								<button class="launch-button" type="button" onclick={() => void remove(entry)}>Delete</button>
							</div>
						</div>
					{/each}
				</div>
			{/if}
		</main>
	{:else if selected}
		<main class="editor-main">
			<div class="editor-topbar">
				<button class="launch-button editor-home-button" type="button" onclick={backHome}>
					<Icon name="home" size={16} weight="fill" />
					Home
				</button>
				<div class="editor-title">
					<span>{selected.name}</span>
					<span>{formatSize(selected.sizeBytes)} · {formatTime(duration)}</span>
				</div>
				<div class="editor-actions">
					<button class="launch-button" type="button" disabled={undoStack.length === 0} onclick={undo} title="Undo">Undo</button>
					<button class="launch-button" type="button" disabled={redoStack.length === 0} onclick={redo} title="Redo">Redo</button>
					<div class="export-anchor">
						<button class="launch-button export-button" type="button" onclick={() => (exportOpen = !exportOpen)}>Export</button>
						{#if exportOpen}
							<div class="export-popover">
								<div class="export-heading">
									<div>
										<p class="eyebrow">Export</p>
										<h3>Save to device</h3>
									</div>
									<button class="launch-icon-button" type="button" aria-label="Close export" onclick={() => (exportOpen = false)}>
										<Icon name="close" size={16} />
									</button>
								</div>
								<label class="export-row">
									<span>Format</span>
									<select bind:value={exportFormat}>
										<option value="mp4">MP4</option>
										<option value="gif">GIF</option>
									</select>
								</label>
								{#if exportFormat === "mp4"}
									<label class="export-row">
										<span>Resolution</span>
										<select bind:value={exportScale}>
											<option value="source">Source</option>
											<option value="1080">1080p</option>
											<option value="720">720p</option>
										</select>
									</label>
									<label class="export-row">
										<span>Frame rate</span>
										<select bind:value={exportFps}>
											<option value="60">60 fps</option>
											<option value="30">30 fps</option>
										</select>
									</label>
								{/if}
								{#if exportError}<p class="export-error" role="alert">{exportError}</p>{/if}
								{#if exportedPath}
									<p class="export-done">Saved to {exportedPath}</p>
									<button class="launch-button" type="button" onclick={() => revealRecording(exportedPath!)}>Reveal</button>
								{/if}
								<button class="launch-button export-start" type="button" disabled={exporting} onclick={() => void startExport()}>
									{exporting ? "Exporting…" : "Export"}
								</button>
							</div>
						{/if}
					</div>
				</div>
			</div>

			<div class="editor-body">
				<nav class="tool-rail" aria-label="Editor tools">
					{#each [
						{ id: "media", label: "Media" },
						{ id: "scene", label: "Scene" },
						{ id: "annotations", label: "Annotations" },
						{ id: "captions", label: "Captions" },
					] as item (item.id)}
						<button class="tool-button" class:active={tool === item.id} type="button" onclick={() => (tool = item.id as typeof tool)} title={item.label}>
							<span>{item.label.slice(0, 1)}</span>
						</button>
					{/each}
				</nav>

				<section class="preview-panel">
					<div class="preview-stage">
						<!-- svelte-ignore a11y_media_has_caption -->
						<video
							bind:this={video}
							src={assetUrl(selected.path)}
							playsinline
							preload="metadata"
							onloadedmetadata={() => {
								duration = video?.duration ?? 0;
								if (project.trimEnd <= 0) project = { ...project, trimEnd: duration };
							}}
							ontimeupdate={onTimeUpdate}
							onplay={() => (playing = true)}
							onpause={() => (playing = false)}
						></video>
						{#each visibleOverlays as overlay (overlay.id)}
							<div
								class="preview-overlay"
								class:caption={overlay.kind === "caption"}
								style={`left:${overlay.x * 100}%; top:${overlay.y * 100}%; color:${overlay.color}; font-size:${overlay.size}px;`}
							>
								{overlay.text}
							</div>
						{/each}
					</div>
				</section>

				<aside class="inspector">
					{#if tool === "annotations" || tool === "captions"}
						<p class="eyebrow">{tool === "captions" ? "Captions" : "Annotations"}</p>
						<h2>{tool === "captions" ? "Caption track" : "Text overlays"}</h2>
						<button class="launch-button inspector-add" type="button" onclick={() => addOverlay(tool === "captions" ? "caption" : "annotation")}>
							Add {tool === "captions" ? "caption" : "annotation"}
						</button>
						<div class="overlay-list">
							{#each project.overlays.filter((overlay) => overlay.kind === (tool === "captions" ? "caption" : "annotation")) as overlay (overlay.id)}
								<button class="overlay-item" class:active={selectedOverlay === overlay.id} type="button" onclick={() => (selectedOverlay = overlay.id)}>
									<span>{overlay.text || "Empty text"}</span>
									<span>{formatTime(overlay.start)} – {formatTime(overlay.end)}</span>
								</button>
							{/each}
						</div>
						{#if activeOverlay}
							<label class="field">
								<span>Text</span>
								<textarea value={activeOverlay.text} onchange={(event) => updateOverlay(activeOverlay!.id, { text: event.currentTarget.value })}></textarea>
							</label>
							<div class="field-row">
								<label class="field">
									<span>Start</span>
									<input type="number" min="0" step="0.1" value={activeOverlay.start} onchange={(event) => updateOverlay(activeOverlay!.id, { start: Number(event.currentTarget.value) })} />
								</label>
								<label class="field">
									<span>End</span>
									<input type="number" min="0" step="0.1" value={activeOverlay.end} onchange={(event) => updateOverlay(activeOverlay!.id, { end: Number(event.currentTarget.value) })} />
								</label>
							</div>
							<div class="field-row">
								<label class="field">
									<span>Size</span>
									<input type="number" min="10" max="120" value={activeOverlay.size} onchange={(event) => updateOverlay(activeOverlay!.id, { size: Number(event.currentTarget.value) })} />
								</label>
								<label class="field">
									<span>Colour</span>
									<input type="color" value={activeOverlay.color} onchange={(event) => updateOverlay(activeOverlay!.id, { color: event.currentTarget.value })} />
								</label>
							</div>
							<button class="launch-button inspector-delete" type="button" onclick={() => removeOverlay(activeOverlay!.id)}>Delete overlay</button>
						{/if}
					{:else}
						<p class="eyebrow">Recording</p>
						<h2>{selected.name}</h2>
						<dl>
							<div><dt>File</dt><dd>{selected.path}</dd></div>
							<div><dt>Created</dt><dd>{formatDate(selected.createdAtMs)}</dd></div>
							<div><dt>Cursor track</dt><dd>{selected.cursor ? "Available" : "Not captured"}</dd></div>
						</dl>
						<div class="trim-controls">
							<p class="eyebrow">Trim</p>
							<label class="field">
								<span>Start · {formatTime(project.trimStart)}</span>
								<input type="range" min="0" max={duration || 0} step="0.01" value={project.trimStart} onchange={(event) => setTrim("start", Number(event.currentTarget.value))} />
							</label>
							<label class="field">
								<span>End · {formatTime(project.trimEnd)}</span>
								<input type="range" min="0" max={duration || 0} step="0.01" value={project.trimEnd} onchange={(event) => setTrim("end", Number(event.currentTarget.value))} />
							</label>
						</div>
						<p class="inspector-note">Annotations and captions are added from the left tools. Scene, backgrounds and cursor styling come next.</p>
					{/if}
				</aside>
			</div>

			<section class="timeline">
				<div class="timeline-controls">
					<button class="launch-icon-button" type="button" aria-label={playing ? "Pause" : "Play"} onclick={togglePlayback}>
						<Icon name={playing ? "pause" : "play"} size={18} weight="fill" />
					</button>
					<span class="timeline-time">{formatTime(currentTime)} / {formatTime(duration)}</span>
					<button class="launch-button" type="button" onclick={splitAtPlayhead}>Split</button>
					<span class="timeline-spacer"></span>
					<span class="timeline-hint">Trim: {formatTime(project.trimStart)} – {formatTime(project.trimEnd)}</span>
				</div>
				<div class="timeline-track" bind:this={trackEl} role="presentation" onclick={seekFromTrack}>
					<div class="timeline-trim" style={`left:${trimStartPct}%; width:${Math.max(0, trimEndPct - trimStartPct)}%`}></div>
					{#each project.splits as split (split)}
						{#if split >= project.trimStart && split <= project.trimEnd}
							<span class="timeline-split" style={`left:${(split / duration) * 100}%`}></span>
						{/if}
					{/each}
					{#each project.overlays as overlay (overlay.id)}
						{#if overlay.start >= project.trimStart && overlay.start <= project.trimEnd}
							<span class="timeline-marker" class:caption={overlay.kind === "caption"} style={`left:${(overlay.start / duration) * 100}%`} title={overlay.text}></span>
						{/if}
					{/each}
					<span class="timeline-playhead" style={`left:${playheadPct}%`}></span>
					<button class="trim-handle" style={`left:${trimStartPct}%`} type="button" aria-label="Trim start" onpointerdown={(event) => beginDrag("start", event)}></button>
					<button class="trim-handle" style={`left:${trimEndPct}%`} type="button" aria-label="Trim end" onpointerdown={(event) => beginDrag("end", event)}></button>
				</div>
				<input class="timeline-scrub" type="range" min="0" max={duration || 0} step="0.01" value={currentTime} aria-label="Seek recording" oninput={seek} />
			</section>
		</main>
	{/if}
</div>

<style>
	.editor-shell {
		display: flex;
		flex-direction: column;
		width: 100%;
		height: 100%;
		overflow: hidden;
		background: #000;
		color: var(--foreground);
	}

	.titlebar {
		display: flex;
		align-items: center;
		justify-content: space-between;
		height: 42px;
		padding-inline: 14px 6px;
		border-bottom: 1px solid color-mix(in oklab, var(--border) 70%, transparent);
		background: color-mix(in oklab, var(--background) 82%, transparent);
	}

	.editor-home {
		min-height: 0;
		flex: 1;
		overflow-y: auto;
		padding: 28px 32px 40px;
	}

	.home-header {
		display: flex;
		align-items: flex-end;
		justify-content: space-between;
		gap: 24px;
		margin-bottom: 24px;
	}

	.eyebrow {
		margin: 0 0 6px;
		color: var(--muted);
		font-size: 10px;
		font-weight: 600;
		letter-spacing: 0.12em;
		text-transform: uppercase;
	}

	.home-header h1 {
		margin: 0;
		font-size: 28px;
		font-weight: 500;
		letter-spacing: -0.04em;
	}

	.home-copy {
		margin: 6px 0 0;
		color: var(--muted);
		font-size: 13px;
	}

	.home-error {
		margin: 0 0 16px;
		padding: 10px 12px;
		border: 1px solid color-mix(in oklab, var(--danger) 35%, transparent);
		border-radius: 8px;
		background: color-mix(in oklab, var(--danger) 12%, transparent);
		font-size: 12px;
	}

	.home-status {
		color: var(--muted);
		font-size: 13px;
	}

	.home-empty {
		display: grid;
		place-items: center;
		min-height: 320px;
		border: 1px dashed color-mix(in oklab, var(--border) 80%, transparent);
		border-radius: 18px;
		background: color-mix(in oklab, var(--surface) 35%, transparent);
		padding: 32px;
		text-align: center;
	}

	.home-empty h2 {
		margin: 14px 0 6px;
		font-size: 18px;
		font-weight: 500;
	}

	.home-empty p {
		max-width: 420px;
		margin: 0;
		color: var(--muted);
		font-size: 13px;
		line-height: 1.6;
	}

	.empty-mark {
		display: grid;
		place-items: center;
		width: 56px;
		height: 56px;
		border: 1px solid var(--border);
		border-radius: 16px;
		background: var(--surface);
	}

	.empty-mark img {
		width: 28px;
		height: 28px;
	}

	.recording-grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
		gap: 16px;
	}

	.recording-card {
		overflow: hidden;
		border: 1px solid var(--border);
		border-radius: 14px;
		background: var(--surface);
	}

	.recording-open {
		display: flex;
		width: 100%;
		flex-direction: column;
		border: 0;
		background: transparent;
		color: inherit;
		font-family: inherit;
		text-align: left;
		cursor: pointer;
	}

	.recording-thumb {
		display: block;
		aspect-ratio: 16 / 9;
		overflow: hidden;
		background: var(--background);
	}

	.recording-thumb img {
		width: 100%;
		height: 100%;
		object-fit: cover;
	}

	.thumb-fallback {
		display: grid;
		place-items: center;
		width: 100%;
		height: 100%;
		color: var(--muted);
		background: var(--surface-secondary);
	}

	.recording-meta {
		display: flex;
		flex-direction: column;
		gap: 4px;
		padding: 12px 14px;
	}

	.recording-name {
		overflow: hidden;
		font-size: 13px;
		font-weight: 500;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.recording-sub {
		color: var(--muted);
		font-size: 11px;
	}

	.recording-actions {
		display: flex;
		justify-content: flex-end;
		gap: 4px;
		padding: 0 8px 8px;
	}

	.recording-actions .launch-button {
		height: 28px;
		font-size: 11px;
	}

	.editor-main {
		display: flex;
		min-height: 0;
		flex: 1;
		flex-direction: column;
	}

	.editor-topbar {
		display: flex;
		align-items: center;
		gap: 16px;
		height: 54px;
		padding-inline: 14px;
		border-bottom: 1px solid var(--border);
		background: var(--surface);
	}

	.editor-home-button {
		gap: 6px;
	}

	.editor-title {
		display: flex;
		min-width: 0;
		flex: 1;
		flex-direction: column;
		gap: 2px;
	}

	.editor-title span:first-child {
		overflow: hidden;
		font-size: 13px;
		font-weight: 500;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.editor-title span:last-child {
		color: var(--muted);
		font-size: 11px;
	}

	.editor-actions {
		display: flex;
		gap: 4px;
	}

	.editor-actions .launch-button {
		height: 30px;
		font-size: 12px;
	}

	.export-anchor {
		position: relative;
	}

	.export-button {
		background: var(--accent);
		color: var(--accent-foreground);
	}

	.export-popover {
		position: absolute;
		top: calc(100% + 8px);
		right: 0;
		z-index: 20;
		width: 300px;
		padding: 14px;
		border: 1px solid var(--separator);
		border-radius: 14px;
		background: var(--overlay);
		box-shadow: 0 18px 48px rgb(0 0 0 / 45%);
	}

	.export-heading {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 12px;
		margin-bottom: 12px;
	}

	.export-heading h3 {
		margin: 0;
		font-size: 15px;
		font-weight: 500;
	}

	.export-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		margin-bottom: 10px;
		color: var(--muted);
		font-size: 12px;
	}

	.export-row select {
		min-width: 120px;
		height: 30px;
		padding-inline: 8px;
		border: 1px solid var(--border);
		border-radius: 8px;
		background: var(--surface);
		color: var(--foreground);
		font-family: inherit;
		font-size: 12px;
	}

	.export-start {
		width: 100%;
		margin-top: 6px;
		background: var(--accent);
		color: var(--accent-foreground);
	}

	.export-error {
		margin: 8px 0;
		color: var(--danger);
		font-size: 11px;
	}

	.export-done {
		margin: 8px 0;
		color: var(--muted);
		font-size: 11px;
		overflow-wrap: anywhere;
	}

	.editor-body {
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
		gap: 6px;
		padding-top: 12px;
		border-right: 1px solid var(--border);
		background: var(--background);
	}

	.tool-button {
		display: grid;
		place-items: center;
		width: 38px;
		height: 38px;
		border: 0;
		border-radius: 10px;
		background: transparent;
		color: var(--muted);
		font-family: inherit;
		font-size: 13px;
		font-weight: 600;
		cursor: pointer;
	}

	.tool-button.active {
		background: var(--surface);
		color: var(--foreground);
	}

	.preview-panel {
		position: relative;
		display: flex;
		min-width: 0;
		flex: 1;
		align-items: center;
		justify-content: center;
		padding: 24px;
		background:
			radial-gradient(circle at 50% 20%, oklch(30% 0.02 260 / 18%), transparent 55%),
			var(--background);
	}

	.preview-stage {
		position: relative;
		display: flex;
		width: 100%;
		max-height: 100%;
		align-items: center;
		justify-content: center;
	}

	.preview-stage video {
		max-width: 100%;
		max-height: calc(100vh - 280px);
		border-radius: 10px;
		background: #000;
		box-shadow: 0 24px 60px rgb(0 0 0 / 35%);
	}

	.preview-overlay {
		position: absolute;
		max-width: 80%;
		transform: translate(-50%, -50%);
		font-weight: 600;
		line-height: 1.2;
		text-align: center;
		text-shadow: 0 2px 10px rgb(0 0 0 / 55%);
		pointer-events: none;
	}

	.preview-overlay.caption {
		padding: 3px 10px;
		border-radius: 6px;
		background: rgb(0 0 0 / 55%);
	}

	.inspector {
		display: flex;
		width: 300px;
		flex-shrink: 0;
		flex-direction: column;
		overflow-y: auto;
		padding: 18px;
		border-left: 1px solid var(--border);
		background: var(--surface);
	}

	.inspector h2 {
		margin: 0 0 14px;
		overflow-wrap: anywhere;
		font-size: 15px;
		font-weight: 500;
	}

	.inspector dl {
		display: flex;
		flex-direction: column;
		gap: 12px;
		margin: 0;
	}

	.inspector dl div {
		display: flex;
		flex-direction: column;
		gap: 3px;
	}

	.inspector dt {
		color: var(--muted);
		font-size: 10px;
		font-weight: 600;
		letter-spacing: 0.08em;
		text-transform: uppercase;
	}

	.inspector dd {
		margin: 0;
		overflow-wrap: anywhere;
		font-size: 12px;
		line-height: 1.5;
	}

	.inspector-note {
		margin: 20px 0 0;
		padding-top: 14px;
		border-top: 1px solid var(--separator);
		color: var(--muted);
		font-size: 11px;
		line-height: 1.6;
	}

	.inspector-add {
		width: 100%;
		margin-bottom: 10px;
		background: var(--accent);
		color: var(--accent-foreground);
	}

	.inspector-delete {
		width: 100%;
		margin-top: 8px;
		color: var(--danger);
	}

	.overlay-list {
		display: flex;
		flex-direction: column;
		gap: 4px;
		margin-bottom: 12px;
	}

	.overlay-item {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		padding: 7px 9px;
		border: 1px solid transparent;
		border-radius: 8px;
		background: var(--surface-secondary);
		color: var(--foreground);
		font-family: inherit;
		font-size: 11px;
		text-align: left;
		cursor: pointer;
	}

	.overlay-item.active {
		border-color: var(--accent);
	}

	.overlay-item span:first-child {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.overlay-item span:last-child {
		flex-shrink: 0;
		color: var(--muted);
	}

	.field {
		display: flex;
		flex-direction: column;
		gap: 5px;
		margin-bottom: 8px;
		color: var(--muted);
		font-size: 11px;
	}

	.field-row {
		display: flex;
		gap: 8px;
	}

	.field-row .field {
		flex: 1;
	}

	.field input,
	.field textarea {
		width: 100%;
		box-sizing: border-box;
		border: 1px solid var(--border);
		border-radius: 8px;
		background: var(--background);
		color: var(--foreground);
		font-family: inherit;
		font-size: 12px;
	}

	.field input {
		height: 30px;
		padding-inline: 8px;
	}

	.field textarea {
		min-height: 64px;
		padding: 7px 8px;
		resize: vertical;
	}

	.field input[type="color"] {
		padding: 3px;
	}

	.field input[type="range"] {
		height: 20px;
		padding: 0;
	}

	.trim-controls {
		margin-top: 20px;
		padding-top: 16px;
		border-top: 1px solid var(--separator);
	}

	.timeline {
		flex-shrink: 0;
		padding: 10px 16px 14px;
		border-top: 1px solid var(--border);
		background: var(--surface);
	}

	.timeline-controls {
		display: flex;
		align-items: center;
		gap: 10px;
		margin-bottom: 8px;
	}

	.timeline-controls .launch-button {
		height: 28px;
	}

	.timeline-time {
		color: var(--muted);
		font-size: 11px;
		font-variant-numeric: tabular-nums;
	}

	.timeline-spacer {
		flex: 1;
	}

	.timeline-hint {
		color: var(--muted);
		font-size: 11px;
	}

	.timeline-track {
		position: relative;
		height: 46px;
		margin-bottom: 8px;
		overflow: hidden;
		border: 1px solid var(--separator);
		border-radius: 8px;
		background: color-mix(in oklab, var(--accent) 12%, var(--surface-secondary));
		cursor: crosshair;
	}

	.timeline-trim {
		position: absolute;
		top: 0;
		bottom: 0;
		border: 1px solid var(--accent);
		border-radius: 6px;
		background: color-mix(in oklab, var(--accent) 26%, transparent);
	}

	.timeline-split {
		position: absolute;
		top: 0;
		bottom: 0;
		width: 1px;
		background: #fff;
		opacity: 0.62;
	}

	.timeline-marker {
		position: absolute;
		bottom: 4px;
		width: 7px;
		height: 7px;
		border-radius: 50%;
		background: var(--warning);
	}

	.timeline-marker.caption {
		background: var(--success);
	}

	.timeline-playhead {
		position: absolute;
		top: 0;
		bottom: 0;
		width: 2px;
		background: #fff;
		pointer-events: none;
	}

	.trim-handle {
		position: absolute;
		top: -1px;
		bottom: -1px;
		width: 8px;
		padding: 0;
		border: 1px solid var(--accent);
		border-radius: 3px;
		background: var(--accent);
		transform: translateX(-50%);
		cursor: ew-resize;
	}

	.timeline-scrub {
		width: 100%;
		accent-color: var(--accent);
	}
</style>
