<script lang="ts">
	import { onMount } from "svelte";
	import { convertFileSrc } from "@tauri-apps/api/core";
	import { getCurrentWindow } from "@tauri-apps/api/window";
	import mark from "../assets/brand/recordly-mark.svg";
	import Icon from "../lib/Icon.svelte";
	import {
		deleteRecording,
		isTauri,
		listRecordings,
		revealRecording,
		type RecordingEntry,
	} from "../lib/bridge";
	import { getWindowType } from "../lib/windowType";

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
	let playing = $state(false);
	let currentTime = $state(0);
	let duration = $state(0);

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

	function openRecording(entry: RecordingEntry) {
		selected = entry;
		view = "editor";
		currentTime = 0;
		duration = 0;
		playing = false;
	}

	function backHome() {
		if (video) video.pause();
		playing = false;
		view = "home";
	}

	function togglePlayback() {
		if (!video) return;
		if (video.paused) {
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
			<span
				class="rounded-full border border-border/70 px-2 py-0.5 text-[10px] font-medium tracking-[0.08em] text-muted uppercase"
			>
				{windowType}
			</span>
		</div>
		<div class="flex items-center gap-0.5">
			<button class="window-control" type="button" aria-label="Minimize" onclick={minimize}>
				<svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
					<path d="M2 5h6" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" />
				</svg>
			</button>
			<button
				class="window-control"
				type="button"
				aria-label={maximized ? "Restore" : "Maximize"}
				onclick={toggleMaximize}
			>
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
							<button class="recording-open" type="button" onclick={() => openRecording(entry)}>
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
					<span>{formatSize(selected.sizeBytes)}</span>
				</div>
				<div class="editor-actions">
					<button class="launch-button" type="button" disabled title="Editing lands in Phase 3">Undo</button>
					<button class="launch-button" type="button" disabled title="Editing lands in Phase 3">Redo</button>
					<button class="launch-button" type="button" disabled title="Export lands in Phase 4">Export</button>
				</div>
			</div>

			<div class="editor-body">
				<nav class="tool-rail" aria-label="Editor tools">
					{#each ["Media", "Scene", "Captions", "Audio", "Cursor"] as tool, index (tool)}
						<button class="tool-button" type="button" class:active={index === 0} disabled={index !== 0} title={`${tool} tools land in Phase 3`}>
							<span>{tool.slice(0, 1)}</span>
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
							}}
							ontimeupdate={() => {
								currentTime = video?.currentTime ?? 0;
							}}
							onplay={() => (playing = true)}
							onpause={() => (playing = false)}
						></video>
					</div>
				</section>

				<aside class="inspector">
					<p class="eyebrow">Recording</p>
					<h2>{selected.name}</h2>
					<dl>
						<div><dt>File</dt><dd>{selected.path}</dd></div>
						<div><dt>Created</dt><dd>{formatDate(selected.createdAtMs)}</dd></div>
						<div><dt>Cursor track</dt><dd>{selected.cursor ? "Available" : "Not captured"}</dd></div>
					</dl>
					<p class="inspector-note">Scene, captions, annotations and cursor styling land in the editor phase.</p>
				</aside>
			</div>

			<section class="timeline">
				<div class="timeline-controls">
					<button class="launch-icon-button" type="button" aria-label={playing ? "Pause" : "Play"} onclick={togglePlayback}>
						<Icon name={playing ? "pause" : "play"} size={18} weight="fill" />
					</button>
					<span class="timeline-time">{formatTime(currentTime)} / {formatTime(duration)}</span>
					<span class="timeline-spacer"></span>
					<span class="timeline-hint">Timeline editing lands in Phase 3</span>
				</div>
				<input
					class="timeline-scrub"
					type="range"
					min="0"
					max={duration || 0}
					step="0.01"
					value={currentTime}
					aria-label="Seek recording"
					oninput={seek}
				/>
				<div class="timeline-track">
					<div class="timeline-clip" style={`width: ${duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0}%`}></div>
				</div>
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

	.editor-body {
		display: flex;
		min-height: 0;
		flex: 1;
	}

	.tool-rail {
		display: flex;
		width: 52px;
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
		width: 36px;
		height: 36px;
		border: 0;
		border-radius: 10px;
		background: transparent;
		color: var(--muted);
		font-family: inherit;
		font-size: 13px;
		font-weight: 600;
		cursor: default;
	}

	.tool-button.active {
		background: var(--surface);
		color: var(--foreground);
	}

	.preview-panel {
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
		display: flex;
		width: 100%;
		max-height: 100%;
		align-items: center;
		justify-content: center;
	}

	.preview-stage video {
		max-width: 100%;
		max-height: calc(100vh - 260px);
		border-radius: 10px;
		background: #000;
		box-shadow: 0 24px 60px rgb(0 0 0 / 35%);
	}

	.inspector {
		width: 280px;
		flex-shrink: 0;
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

	.timeline-scrub {
		width: 100%;
		accent-color: var(--accent);
	}

	.timeline-track {
		position: relative;
		height: 34px;
		overflow: hidden;
		border: 1px solid var(--separator);
		border-radius: 8px;
		background: color-mix(in oklab, var(--accent) 16%, var(--surface-secondary));
	}

	.timeline-clip {
		height: 100%;
		background: color-mix(in oklab, var(--accent) 30%, transparent);
		transition: width 80ms linear;
	}
</style>
