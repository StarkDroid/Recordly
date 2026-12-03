<script lang="ts">
	import { onMount } from "svelte";
	import mark from "../assets/brand/recordly-1024.png";
	import { finishOnboardingIntro, isTauri } from "../lib/bridge";

	let releasing = $state(false);

	onMount(() => {
		const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
		const hold = 400;
		const reveal = reduced ? 0 : 720;
		const releaseTimer = setTimeout(() => {
			releasing = true;
			setTimeout(() => {
				if (isTauri()) {
					void finishOnboardingIntro().catch(() => undefined);
				}
			}, 180);
		}, reveal + hold);
		return () => clearTimeout(releaseTimer);
	});
</script>

<div class="intro" aria-hidden="true">
	<div class="intro-backdrop"></div>
	<div class="intro-brand" data-releasing={releasing}>
		<div class="intro-logo">
			<img src={mark} alt="" class="intro-mark" draggable="false" />
		</div>
	</div>
</div>

<style>
	.intro {
		position: fixed;
		inset: 0;
		display: grid;
		place-items: center;
		overflow: hidden;
		background: transparent;
	}

	.intro-backdrop {
		position: absolute;
		inset: 0;
		background: rgb(14 26 50 / 12%);
		animation: intro-dim 140ms ease-out both;
	}

	.intro-brand {
		position: relative;
		transition: opacity 180ms ease-out;
	}

	.intro-brand[data-releasing="true"] {
		opacity: 0;
	}

	.intro-logo {
		display: grid;
		place-items: center;
		width: calc(min(520px, 85vmin) * 0.3);
		aspect-ratio: 1;
	}

	.intro-mark {
		width: 100%;
		height: auto;
		user-select: none;
		animation: intro-mark 550ms cubic-bezier(0.22, 1, 0.36, 1) both;
	}

	@keyframes intro-dim {
		from {
			opacity: 0;
		}
		to {
			opacity: 1;
		}
	}

	@keyframes intro-mark {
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
		.intro-backdrop,
		.intro-mark {
			animation: none;
		}

		.intro-brand {
			transition: none;
		}
	}
</style>
