<script lang="ts">
	import Icon from "../lib/Icon.svelte";
	import { closeWindow, isTauri } from "../lib/bridge";

	type Phase = "available" | "downloading" | "ready" | "error";

	const params = new URLSearchParams(window.location.search);
	const phase = (params.get("phase") ?? "available") as Phase;
	const version = params.get("version") ?? "2.0.1";
	const progress = Math.min(100, Math.max(0, Number(params.get("progress") ?? "42")));
	const experimental = params.get("experimental") === "1";

	const content: Record<Phase, { title: string; detail: string; primary: string }> = {
		available: {
			title: experimental ? "Experimental update available" : "Update available",
			detail: "A new version of Recordly is available.",
			primary: "Download update",
		},
		downloading: {
			title: "Downloading your update",
			detail: "Downloading in the background. Keep working; restart when you are ready.",
			primary: "",
		},
		ready: {
			title: "Ready to restart",
			detail: "The update is ready. Restart Recordly to finish.",
			primary: "Restart to update",
		},
		error: {
			title: "Couldn't check for updates",
			detail: "Recordly couldn't reach the update server. Check your connection.",
			primary: "Try again",
		},
	};

	const copy = $derived(content[phase]);

	function close() {
		if (isTauri()) {
			void closeWindow("update-toast");
		} else {
			window.close();
		}
	}
</script>

<div class="update-window launch-theme">
	<div class="update-card" role="status" aria-live="polite" aria-label="Recordly update">
		<div
			class="update-icon"
			data-phase={phase}
		>
			{#if phase === "downloading"}
				<Icon name="refresh" size={20} weight="bold" class="update-spin" />
			{:else if phase === "ready"}
				<Icon name="checkCircle" size={20} weight="fill" />
			{:else if phase === "error"}
				<Icon name="dangerCircle" size={20} weight="fill" />
			{:else}
				<Icon name="download" size={20} weight="bold" />
			{/if}
		</div>

		<div class="update-content">
			<div class="update-heading">
				<h1>{copy.title}</h1>
				<span class="update-chip">v{version.replace(/^v/, "")}</span>
				{#if experimental}<span class="update-chip update-chip-accent">Experimental</span>{/if}
			</div>
			<p>{copy.detail}</p>

			{#if phase === "downloading"}
				<div class="update-progress-block">
					<div
						class="update-progress"
						role="progressbar"
						aria-label="Downloading update"
						aria-valuemin="0"
						aria-valuemax="100"
						aria-valuenow={progress}
					>
						<span style={`width: ${progress}%`}></span>
					</div>
					<div class="update-progress-meta">
						<strong>{progress}%</strong>
						<span>{Math.round(progress * 1.14)} MB of 112 MB</span>
					</div>
				</div>
			{/if}

			<div class="update-actions">
				<button class="launch-button update-secondary" type="button" onclick={close}>
					Not now
				</button>
				{#if phase !== "downloading"}
					<button
						class="launch-button update-primary"
						type="button"
						onclick={close}
					>
						{copy.primary}
					</button>
				{/if}
			</div>
		</div>
	</div>
</div>

<style>
	.update-window {
		display: flex;
		align-items: stretch;
		justify-content: center;
		width: 100%;
		height: 100%;
		padding: 8px;
		box-sizing: border-box;
		background: transparent;
	}

	.update-card {
		display: flex;
		width: 100%;
		max-width: 440px;
		height: 100%;
		gap: 12px;
		padding: 16px;
		border: 1px solid var(--separator);
		border-radius: 16px;
		background: var(--overlay);
		box-shadow: 0 8px 28px rgb(0 0 0 / 12%);
		box-sizing: border-box;
	}

	.update-icon {
		display: grid;
		flex: 0 0 32px;
		place-items: center;
		width: 32px;
		height: 32px;
		border-radius: 7px;
		background: color-mix(in oklab, var(--accent) 12%, transparent);
		color: var(--accent);
	}

	.update-icon[data-phase="ready"] {
		background: color-mix(in oklab, var(--success) 12%, transparent);
		color: var(--success);
	}

	.update-icon[data-phase="error"] {
		background: color-mix(in oklab, var(--danger) 14%, transparent);
		color: var(--danger);
	}

	.update-content {
		display: flex;
		min-width: 0;
		flex: 1;
		flex-direction: column;
	}

	.update-heading {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 6px;
		min-height: 19px;
	}

	.update-heading h1 {
		margin: 0;
		font-size: 13px;
		font-weight: 600;
		line-height: 1.35;
	}

	.update-chip {
		display: inline-flex;
		align-items: center;
		height: 20px;
		padding-inline: 8px;
		border-radius: 999px;
		background: var(--default);
		color: var(--muted);
		font-size: 10px;
		font-weight: 500;
	}

	.update-chip-accent {
		background: var(--accent-soft);
		color: var(--accent);
	}

	.update-content > p {
		margin: 4px 0 0;
		color: var(--muted);
		font-size: 12px;
		line-height: 1.45;
	}

	.update-progress-block {
		margin-top: 12px;
	}

	.update-progress {
		overflow: hidden;
		width: 100%;
		height: 8px;
		border-radius: 999px;
		background: var(--default);
	}

	.update-progress > span {
		display: block;
		height: 100%;
		border-radius: inherit;
		background: var(--accent);
		transition: width 180ms ease;
	}

	.update-progress-meta {
		display: flex;
		justify-content: space-between;
		gap: 12px;
		margin-top: 6px;
		color: var(--muted);
		font-size: 10px;
	}

	.update-progress-meta strong {
		color: var(--foreground);
		font-weight: 600;
	}

	.update-actions {
		display: flex;
		flex-wrap: wrap;
		justify-content: flex-end;
		gap: 8px;
		margin-top: auto;
		padding-top: 12px;
	}

	.update-secondary {
		height: 28px;
		padding-inline: 10px;
		background: var(--default);
		font-size: 12px;
	}

	.update-primary {
		height: 28px;
		padding-inline: 10px;
		background: var(--accent);
		color: var(--accent-foreground);
		font-size: 12px;
	}

	.update-primary:hover {
		background: var(--accent);
		filter: brightness(1.08);
	}

	:global(.update-spin) {
		animation: update-spin 900ms linear infinite;
	}

	@keyframes update-spin {
		to {
			transform: rotate(360deg);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		:global(.update-spin) {
			animation: none;
		}
	}
</style>
