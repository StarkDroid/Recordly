<script lang="ts">
	import { onMount } from "svelte";
	import {
		closeWindow,
		isTauri,
		listMonitors,
		setSelectedSource,
		type MonitorInfo,
	} from "../lib/bridge";

	let monitors = $state<MonitorInfo[]>([]);
	let loading = $state(true);
	let selecting = $state(false);
	let error = $state<string | null>(null);

	async function refresh() {
		loading = true;
		error = null;
		try {
			monitors = isTauri() ? await listMonitors() : [];
		} catch (cause) {
			error = cause instanceof Error ? cause.message : String(cause);
		} finally {
			loading = false;
		}
	}

	function close() {
		if (isTauri()) {
			void closeWindow("source-selector");
		} else {
			window.close();
		}
	}

	async function select(monitor: MonitorInfo, index: number) {
		if (selecting) return;
		selecting = true;
		const name = displayName(monitor, index);
		try {
			if (isTauri()) await setSelectedSource(name);
			close();
		} catch (cause) {
			error = cause instanceof Error ? cause.message : String(cause);
		} finally {
			selecting = false;
		}
	}

	function displayName(monitor: MonitorInfo, index: number) {
		const name = monitor.name?.trim();
		if (!name || /^\\\\\.\\DISPLAY/i.test(name) || /^DISPLAY\d/i.test(name)) {
			return monitor.primary ? "Built-in Display" : `Display ${index + 1}`;
		}
		return name;
	}

	function label(monitor: MonitorInfo, index: number) {
		const name = displayName(monitor, index);
		return monitor.primary ? `${name} — Primary` : name;
	}

	function dimensions(monitor: MonitorInfo) {
		const factor = monitor.scaleFactor || 1;
		return `${Math.round(monitor.width / factor)} × ${Math.round(monitor.height / factor)}`;
	}

	onMount(() => {
		void refresh();
		const onKey = (event: KeyboardEvent) => {
			if (event.key === "Escape") close();
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	});
</script>

<div class="source-selector launch-theme">
	<header class="source-header" data-tauri-drag-region>
		<div>
			<h1>Choose recording source</h1>
			<p>Choose a screen or window. Recording starts from the recording controls.</p>
		</div>
		<button class="launch-button" type="button" onclick={close}>Cancel</button>
	</header>

	<div class="source-body">
		{#if error}
			<p class="source-error" role="alert">{error}</p>
		{/if}

		{#if loading || monitors.length === 0}
			<p class="source-status" role="status">
				{loading ? "Loading sources…" : "No sources found"}
			</p>
		{:else}
			<section class="source-section">
				<h2>Screens</h2>
				<div class="source-list">
					{#each monitors as monitor, index (monitor.name ?? index)}
						<button
							class="source-row"
							type="button"
							disabled={selecting}
							onclick={() => void select(monitor, index)}
						>
							<span class="source-thumb" aria-hidden="true">
								<svg viewBox="0 0 160 90" width="80" height="45">
									<defs>
										<linearGradient id={`screen-${index}`} x1="0" y1="0" x2="1" y2="1">
											<stop offset="0" stop-color="#1e3a8a" />
											<stop offset="1" stop-color="#0f766e" />
										</linearGradient>
									</defs>
									<rect width="160" height="90" rx="6" fill={`url(#screen-${index})`} />
									<rect x="12" y="14" width="88" height="6" rx="3" fill="#fff" opacity=".5" />
									<rect x="12" y="26" width="60" height="5" rx="2.5" fill="#fff" opacity=".3" />
									<rect x="12" y="56" width="136" height="22" rx="5" fill="#000" opacity=".22" />
								</svg>
							</span>
							<span class="source-copy">
								<span class="source-name">{label(monitor, index)}</span>
								<span class="source-meta">{dimensions(monitor)}</span>
							</span>
						</button>
					{/each}
				</div>
			</section>
		{/if}
	</div>

	<footer class="source-footer">
		<button class="launch-button" type="button" disabled={loading || selecting} onclick={refresh}>
			Refresh
		</button>
	</footer>
</div>

<style>
	.source-selector {
		display: flex;
		flex-direction: column;
		width: 100%;
		height: 100%;
		overflow: hidden;
		border: 1px solid var(--separator);
		border-radius: 16px;
		background: var(--surface);
		color: var(--foreground);
	}

	.source-header {
		display: flex;
		flex-shrink: 0;
		align-items: flex-start;
		justify-content: space-between;
		gap: 16px;
		padding: 16px;
		border-bottom: 1px solid var(--separator);
	}

	.source-header h1 {
		margin: 0;
		font-size: 18px;
		font-weight: 600;
		letter-spacing: -0.01em;
	}

	.source-header p {
		margin: 4px 0 0;
		color: var(--muted);
		font-size: 12px;
		line-height: 1.45;
	}

	.source-body {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		padding: 12px;
	}

	.source-status {
		padding: 24px 0;
		color: var(--muted);
		font-size: 13px;
		text-align: center;
	}

	.source-error {
		margin: 0 0 12px;
		padding: 12px;
		border-radius: 8px;
		background: color-mix(in oklab, var(--danger) 10%, transparent);
		color: var(--danger);
		font-size: 13px;
	}

	.source-section {
		margin-bottom: 12px;
	}

	.source-section h2 {
		margin: 0;
		padding: 8px;
		color: var(--muted);
		font-size: 12px;
		font-weight: 600;
	}

	.source-list {
		display: flex;
		flex-direction: column;
		gap: 4px;
	}

	.source-row {
		display: flex;
		width: 100%;
		align-items: center;
		gap: 12px;
		padding: 8px 12px;
		border: 0;
		border-radius: 12px;
		background: transparent;
		color: var(--foreground);
		font-family: inherit;
		text-align: left;
		cursor: pointer;
		transition: background-color 120ms ease;
	}

	.source-row:hover {
		background: var(--default-hover);
	}

	.source-row:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: -2px;
	}

	.source-row:disabled {
		cursor: wait;
		opacity: 0.6;
	}

	.source-thumb {
		flex-shrink: 0;
		overflow: hidden;
		border-radius: 8px;
		background: var(--surface-secondary);
		line-height: 0;
	}

	.source-copy {
		display: flex;
		min-width: 0;
		flex-direction: column;
		gap: 2px;
	}

	.source-name {
		overflow: hidden;
		font-size: 13px;
		font-weight: 500;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.source-meta {
		color: var(--muted);
		font-size: 11px;
	}

	.source-footer {
		display: flex;
		flex-shrink: 0;
		justify-content: flex-end;
		padding: 12px;
		border-top: 1px solid var(--separator);
	}
</style>
