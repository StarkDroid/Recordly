<script lang="ts">
	import { onMount } from "svelte";
	import { cancelCountdown, closeWindow, isTauri } from "../lib/bridge";

	const params = new URLSearchParams(window.location.search);
	const initial = Number.parseInt(params.get("seconds") ?? "3", 10);
	let remaining = $state(Number.isFinite(initial) && initial > 0 ? initial : 3);

	function closeWindowOnly() {
		if (isTauri()) {
			void closeWindow("countdown");
		} else {
			window.close();
		}
	}

	function cancel() {
		if (isTauri()) {
			void cancelCountdown();
		} else {
			window.close();
		}
	}

	onMount(() => {
		const timer = setInterval(() => {
			if (remaining > 1) {
				remaining -= 1;
			} else {
				clearInterval(timer);
				closeWindowOnly();
			}
		}, 1000);
		const onKey = (event: KeyboardEvent) => {
			if (event.key === "Escape") cancel();
		};
		window.addEventListener("keydown", onKey);
		return () => {
			clearInterval(timer);
			window.removeEventListener("keydown", onKey);
		};
	});
</script>

<div class="countdown-root" role="presentation">
	<div
		class="countdown-card"
		role="status"
		aria-live="assertive"
		aria-label={`${remaining}`}
		data-countdown={remaining}
	>
		<span class="countdown-value">{remaining}</span>
		<button class="launch-button countdown-cancel" type="button" onclick={cancel}>Cancel</button>
	</div>
</div>

<style>
	.countdown-root {
		position: fixed;
		inset: 0;
		display: grid;
		place-items: center;
		background: transparent;
	}

	.countdown-card {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 4px;
		width: 176px;
		height: 176px;
		border: 1px solid var(--separator);
		border-radius: calc(var(--radius) * 1.5);
		background: var(--overlay);
		color: var(--foreground);
		box-shadow: var(--overlay-shadow);
		cursor: default;
	}

	.countdown-value {
		font-size: 72px;
		font-weight: 400;
		line-height: 1;
		font-variant-numeric: tabular-nums;
		animation: countdown-in 220ms cubic-bezier(0.22, 1, 0.36, 1);
	}

	.countdown-cancel {
		height: 28px;
		padding-inline: 10px;
		color: var(--muted);
		font-size: 12px;
	}

	@keyframes countdown-in {
		from {
			opacity: 0;
			transform: translateY(8px) scale(0.96);
		}
		to {
			opacity: 1;
			transform: none;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.countdown-value {
			animation: none;
		}
	}
</style>
