<script lang="ts">
	import { onMount, tick } from "svelte";
	import { convertFileSrc } from "@tauri-apps/api/core";
	import demo from "../assets/brand/recordly-demo.jpg";
	import mark from "../assets/brand/recordly-mark.svg";
	import Icon from "../lib/Icon.svelte";
	import { closeWindow, getOnboardingMedia, isTauri, showWindow } from "../lib/bridge";

	let screenAllowed = $state(false);
	let accessibilityAllowed = $state(false);
	let videoEl = $state<HTMLVideoElement | null>(null);
	let audioEl = $state<HTMLAudioElement | null>(null);
	let demoUrl = $state<string | null>(null);
	let soundtrackUrl = $state<string | null>(null);
	let musicMuted = $state(false);

	const STILL_DURATION_MS = 2500;

	onMount(() => {
		const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
		const timer = setTimeout(() => {
			if (reducedMotion.matches || document.hidden) return;
			if (!videoEl) return;
			videoEl.muted = true;
			void videoEl.play().catch(() => {
				// Keep the poster visible when autoplay is unavailable.
			});
		}, STILL_DURATION_MS);
		if (isTauri()) {
			void getOnboardingMedia()
				.then(async (media) => {
					demoUrl = media.demo ? convertFileSrc(media.demo) : null;
					soundtrackUrl = media.soundtrack ? convertFileSrc(media.soundtrack) : null;
					await tick();
					if (!audioEl || !soundtrackUrl) return;
					audioEl.volume = 0.35;
					void audioEl.play().catch(() => {
						musicMuted = true;
					});
				})
				.catch(() => undefined);
		}
		return () => clearTimeout(timer);
	});

	function toggleMusic() {
		if (!audioEl) return;
		if (audioEl.paused) void audioEl.play().catch(() => undefined);
		musicMuted = !musicMuted;
		audioEl.muted = musicMuted;
	}

	function close() {
		if (isTauri()) {
			void closeWindow("onboarding");
		} else {
			window.close();
		}
	}

	async function finish() {
		if (isTauri()) {
			try {
				await showWindow("hud-overlay");
			} catch {
				// Keep the onboarding window usable if the HUD cannot open.
			}
		}
		close();
	}
</script>

<div class="onboarding-root launch-theme">
	<div class="onboarding-artwork">
		{#if demoUrl}
			<video bind:this={videoEl} src={demoUrl} poster={demo} muted playsinline loop preload="auto" aria-hidden="true"></video>
		{:else}
			<img src={demo} alt="" draggable="false" aria-hidden="true" />
		{/if}
		{#if soundtrackUrl}
			<audio bind:this={audioEl} src={soundtrackUrl} loop></audio>
			<button class="onboarding-music" type="button" aria-label={musicMuted ? "Unmute music" : "Mute music"} onclick={toggleMusic}>
				<Icon name="volumeLoud" size={14} />
			</button>
		{/if}
		<div class="onboarding-artwork-fade"></div>
	</div>

	<button class="onboarding-close" type="button" aria-label="Close" onclick={close}>
		<Icon name="close" size={16} />
	</button>

	<div class="onboarding-content">
		<h1>
			Allow <span class="onboarding-title-mark" style={`--mark: url(${mark})`}></span> Recordly to
			record
		</h1>

		<div class="onboarding-rows">
			<div class="onboarding-row">
				<div class="onboarding-copy">
					<h2>Screen Recording</h2>
					<p>Capture a screen, window or selected area.</p>
				</div>
				<button
					class="onboarding-allow"
					type="button"
					data-allowed={screenAllowed}
					onclick={() => (screenAllowed = true)}
				>
					{screenAllowed ? "Allowed" : "Allow Screen Recording"}
				</button>
			</div>

			<div class="onboarding-row">
				<div class="onboarding-copy">
					<h2>Accessibility</h2>
					<p>Track your cursor and highlight clicks.</p>
				</div>
				<button
					class="onboarding-allow"
					type="button"
					data-allowed={accessibilityAllowed}
					onclick={() => (accessibilityAllowed = true)}
				>
					{accessibilityAllowed ? "Allowed" : "Allow Accessibility"}
				</button>
			</div>
		</div>

		<footer class="onboarding-footer">
			<button class="onboarding-start" type="button" onclick={() => void finish()}>
				Start recording
				<Icon name="arrowRight" size={16} />
			</button>
		</footer>
	</div>
</div>

<style>
	.onboarding-root {
		position: relative;
		display: flex;
		flex-direction: column;
		width: 100%;
		height: 100%;
		overflow: hidden;
		background: #111214;
		color: var(--foreground);
	}

	.onboarding-artwork {
		position: relative;
		flex: 0 0 46%;
		min-height: 180px;
		margin: 8px 8px 0;
		overflow: hidden;
		border-radius: 16px 16px 0 0;
	}

	.onboarding-artwork img,
	.onboarding-artwork video {
		width: 100%;
		height: 100%;
		object-fit: cover;
		filter: brightness(0.78) blur(0.4px);
		user-select: none;
	}
	.onboarding-music {
		position: absolute;
		top: 10px;
		left: 10px;
		z-index: 2;
		display: grid;
		place-items: center;
		width: 28px;
		height: 28px;
		border: 1px solid rgb(255 255 255 / 14%);
		border-radius: 999px;
		background: rgb(0 0 0 / 45%);
		color: #fff;
		cursor: pointer;
	}
	.onboarding-music:hover {
		background: rgb(0 0 0 / 65%);
	}

	.onboarding-artwork-fade {
		position: absolute;
		inset: 0;
		background: linear-gradient(to bottom, transparent 58%, rgb(17 18 20 / 55%) 82%, #111214 100%);
	}

	.onboarding-close {
		position: absolute;
		top: 8px;
		right: 8px;
		z-index: 3;
		display: grid;
		place-items: center;
		width: 32px;
		height: 32px;
		border: 0;
		border-radius: 50%;
		background: transparent;
		color: var(--foreground);
		cursor: pointer;
	}

	.onboarding-content {
		display: flex;
		min-height: 0;
		flex: 1;
		flex-direction: column;
		padding: 0 40px 24px;
	}

	.onboarding-content h1 {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: center;
		gap: 10px;
		margin: 0 0 24px;
		font-size: clamp(24px, 4.2vmin, 34px);
		font-weight: 500;
		letter-spacing: -0.03em;
		line-height: 1.18;
		text-align: center;
	}

	.onboarding-title-mark {
		display: inline-block;
		width: 1.05em;
		height: 1.05em;
		background: var(--accent);
		-webkit-mask-image: var(--mark);
		mask-image: var(--mark);
		-webkit-mask-repeat: no-repeat;
		mask-repeat: no-repeat;
		-webkit-mask-size: contain;
		mask-size: contain;
		-webkit-mask-position: center;
		mask-position: center;
	}

	.onboarding-rows {
		display: flex;
		flex: 1;
		min-height: 0;
		flex-direction: column;
		gap: 22px;
		max-width: 760px;
		width: 100%;
		margin: 0 auto;
	}

	.onboarding-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 24px;
	}

	.onboarding-copy {
		min-width: 0;
		flex: 1;
	}

	.onboarding-copy h2 {
		margin: 0;
		font-size: 16px;
		font-weight: 600;
		line-height: 1.35;
	}

	.onboarding-copy p {
		margin: 4px 0 0;
		color: var(--muted);
		font-size: 13px;
		line-height: 1.5;
	}

	.onboarding-allow {
		width: min(48%, 360px);
		height: 50px;
		flex-shrink: 0;
		border: 0;
		border-radius: 12px;
		background: color-mix(in oklab, var(--foreground) 8%, transparent);
		color: var(--accent);
		font-family: inherit;
		font-size: 14px;
		font-weight: 500;
		cursor: pointer;
		transition:
			background-color 120ms ease,
			color 120ms ease;
	}

	.onboarding-allow:hover {
		background: color-mix(in oklab, var(--foreground) 11%, transparent);
	}

	.onboarding-allow[data-allowed="true"] {
		color: var(--success);
	}

	.onboarding-footer {
		display: flex;
		justify-content: flex-end;
		padding-top: 20px;
	}

	.onboarding-start {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		height: 42px;
		padding-inline: 18px;
		border: 0;
		border-radius: 12px;
		background: var(--accent);
		color: var(--accent-foreground);
		font-family: inherit;
		font-size: 14px;
		font-weight: 500;
		cursor: pointer;
		transition:
			filter 120ms ease,
			opacity 120ms ease;
	}

	.onboarding-start:hover {
		filter: brightness(1.08);
	}

	.onboarding-start:disabled {
		opacity: 0.5;
		cursor: not-allowed;
	}

	@media (max-width: 620px) {
		.onboarding-content {
			padding-inline: 20px;
		}

		.onboarding-row {
			flex-direction: column;
			align-items: stretch;
			gap: 10px;
		}

		.onboarding-allow {
			width: 100%;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.onboarding-allow,
		.onboarding-start {
			transition: none;
		}
	}
</style>
