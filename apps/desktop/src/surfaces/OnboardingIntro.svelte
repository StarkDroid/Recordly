<script lang="ts">
	import { onMount } from "svelte";
	import iconUrl from "../assets/brand/recordlymac-512.png";
	import { finishOnboardingIntro, isTauri, showOnboardingIntro } from "../lib/bridge";
	import { loadOnboardingLogo, playOnboardingGlass } from "../lib/onboardingGlass";

	const LOGO_HOLD_MS = 400;

	let canvas = $state<HTMLCanvasElement | null>(null);
	let mode = $state<"loading" | "glass" | "fallback">("loading");
	let releasing = $state(false);
	let audioContext: AudioContext | null = null;

	function playSoundtrack() {
		try {
			const context = new AudioContext();
			audioContext = context;
			void context.resume().catch(() => undefined);
			const master = context.createGain();
			master.gain.setValueAtTime(0.0001, context.currentTime);
			master.gain.exponentialRampToValueAtTime(0.055, context.currentTime + 0.45);
			master.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 3.1);
			const filter = context.createBiquadFilter();
			filter.type = "lowpass";
			filter.frequency.value = 1400;
			master.connect(filter);
			filter.connect(context.destination);
			for (const [frequency, gainValue] of [
				[220, 0.5],
				[277.18, 0.32],
				[329.63, 0.28],
				[659.25, 0.12],
			] as const) {
				const oscillator = context.createOscillator();
				const gain = context.createGain();
				oscillator.type = "sine";
				oscillator.frequency.value = frequency;
				gain.gain.value = gainValue;
				oscillator.connect(gain);
				gain.connect(master);
				oscillator.start();
				oscillator.stop(context.currentTime + 3.2);
			}
		} catch {
			audioContext = null;
		}
	}

	onMount(() => {
		let disposed = false;
		let usingFallback = false;
		let finishing = false;
		let stopGlass: (() => void) | undefined;
		let holdTimer: ReturnType<typeof setTimeout> | undefined;
		let releaseTimer: ReturnType<typeof setTimeout> | undefined;
		let preparationDeadline: ReturnType<typeof setTimeout> | undefined;

		const ensureShown = async () => {
			if (!isTauri()) return;
			await showOnboardingIntro().catch(() => undefined);
		};

		const finish = () => {
			if (disposed || finishing) return;
			finishing = true;
			releasing = true;
			releaseTimer = setTimeout(() => {
				if (isTauri()) {
					void finishOnboardingIntro().catch(() => undefined);
				}
			}, 180);
		};

		const fallback = () => {
			if (disposed || usingFallback || finishing) return;
			usingFallback = true;
			if (preparationDeadline) clearTimeout(preparationDeadline);
			if (holdTimer) clearTimeout(holdTimer);
			stopGlass?.();
			mode = "fallback";
			holdTimer = setTimeout(finish, 720 + LOGO_HOLD_MS);
		};

		const play = () => {
			preparationDeadline = setTimeout(async () => {
				await ensureShown();
				fallback();
			}, 3000);
			void loadOnboardingLogo(iconUrl)
				.then(async (logo) => {
					if (disposed || usingFallback) return;
					await ensureShown();
					if (disposed || usingFallback || !canvas) return;
					stopGlass = playOnboardingGlass(
						canvas,
						logo,
						() => {
							holdTimer = setTimeout(finish, LOGO_HOLD_MS);
						},
						fallback,
					);
					if (preparationDeadline) clearTimeout(preparationDeadline);
					mode = "glass";
				})
				.catch(async (error) => {
					console.warn("[onboarding] Could not start glass reveal", error);
					await ensureShown();
					fallback();
				});
		};

		// The window is already visible when the renderer mounts, so go straight
		// into the reveal after the current microtask.
		playSoundtrack();
		queueMicrotask(() => {
			if (!disposed) play();
		});

		return () => {
			disposed = true;
			if (preparationDeadline) clearTimeout(preparationDeadline);
			if (holdTimer) clearTimeout(holdTimer);
			if (releaseTimer) clearTimeout(releaseTimer);
			stopGlass?.();
			void audioContext?.close().catch(() => undefined);
		};
	});
</script>

<div class="onboarding-intro" aria-hidden="true">
	<div class="onboarding-intro-backdrop"></div>
	<div class="onboarding-intro-brand" data-releasing={releasing}>
		<div class="onboarding-intro-logo" data-mode={mode}>
			<canvas bind:this={canvas}></canvas>
			{#if mode === "fallback"}
				<img alt="" class="onboarding-intro-fallback" src={iconUrl} draggable="false" />
			{/if}
		</div>
	</div>
</div>

<style>
	.onboarding-intro {
		position: fixed;
		inset: 0;
		display: grid;
		place-items: center;
		overflow: hidden;
		background: transparent;
	}

	.onboarding-intro-backdrop {
		position: absolute;
		inset: 0;
		background: rgb(14 26 50 / 12%);
		animation: onboarding-intro-dim 140ms ease-out both;
	}

	.onboarding-intro-brand {
		--intro-canvas-size: min(520px, 85vmin);
		--intro-logo-size: calc(var(--intro-canvas-size) * 0.3);
		--intro-slide-ease: cubic-bezier(0.22, 1, 0.36, 1);
		position: relative;
		transition: opacity 180ms ease-out;
	}

	.onboarding-intro-brand[data-releasing="true"] {
		opacity: 0;
	}

	.onboarding-intro-logo {
		position: relative;
		display: grid;
		place-items: center;
		width: var(--intro-logo-size);
		aspect-ratio: 1;
	}

	.onboarding-intro-logo canvas {
		position: absolute;
		top: 50%;
		left: 50%;
		width: var(--intro-canvas-size);
		height: var(--intro-canvas-size);
		transform: translate(-50%, -50%);
		visibility: hidden;
	}

	.onboarding-intro-logo[data-mode="glass"] canvas {
		visibility: visible;
	}

	.onboarding-intro-logo .onboarding-intro-fallback {
		width: 100%;
		height: auto;
		animation: onboarding-intro-mark 550ms var(--intro-slide-ease) both;
	}

	@keyframes onboarding-intro-dim {
		from {
			opacity: 0;
		}
		to {
			opacity: 1;
		}
	}

	@keyframes onboarding-intro-mark {
		from {
			opacity: 0;
			transform: scale(0.9);
		}
		to {
			opacity: 1;
			transform: scale(1);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.onboarding-intro-backdrop,
		.onboarding-intro-fallback {
			animation: none;
		}

		.onboarding-intro-brand {
			transition: none;
		}
	}
</style>
