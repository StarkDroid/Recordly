<script lang="ts">
	import { onMount } from "svelte";
	import { acceptCaptureArea, closeWindow, isTauri } from "../lib/bridge";

	interface Point {
		x: number;
		y: number;
	}

	let dragging = $state(false);
	let start = $state<Point>({ x: 0, y: 0 });
	let current = $state<Point>({ x: 0, y: 0 });
	let screen = $state({ width: 1440, height: 900 });
	let handled = false;

	const rect = $derived({
		x: Math.min(start.x, current.x),
		y: Math.min(start.y, current.y),
		width: Math.abs(current.x - start.x),
		height: Math.abs(current.y - start.y),
	});

	function close() {
		if (isTauri()) {
			void closeWindow("capture-picker");
		} else {
			window.close();
		}
	}

	function down(event: PointerEvent) {
		if (event.button !== 0) return;
		dragging = true;
		start = { x: event.clientX, y: event.clientY };
		current = { ...start };
		(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
	}

	function move(event: PointerEvent) {
		if (!dragging) return;
		current = { x: event.clientX, y: event.clientY };
	}

	async function up(event: PointerEvent) {
		if (!dragging || handled) return;
		dragging = false;
		const selection = rect;
		handled = true;
		const area =
			selection.width >= 16 && selection.height >= 16
				? {
						x: Math.round(window.screenX + selection.x),
						y: Math.round(window.screenY + selection.y),
						width: Math.round(selection.width),
						height: Math.round(selection.height),
					}
				: {
						x: Math.round(window.screenX),
						y: Math.round(window.screenY),
						width: screen.width,
						height: screen.height,
					};
		try {
			if (isTauri()) {
				await acceptCaptureArea(area);
			}
		} catch {
			// The overlay still closes even if the host rejected the area.
		}
		close();
		event.preventDefault();
	}

	onMount(() => {
		screen = { width: window.screen.width, height: window.screen.height };
		const onKey = (event: KeyboardEvent) => {
			if (event.key === "Escape") close();
		};
		const onContext = (event: MouseEvent) => {
			event.preventDefault();
			close();
		};
		window.addEventListener("keydown", onKey);
		window.addEventListener("contextmenu", onContext);
		return () => {
			window.removeEventListener("keydown", onKey);
			window.removeEventListener("contextmenu", onContext);
		};
	});
</script>

<svelte:window onpointerdown={down} onpointermove={move} onpointerup={up} />

<div class="picker-root" data-dragging={dragging}>
	<div class="picker-frame"></div>
	<div class="picker-chip">Entire screen · {screen.width} × {screen.height}</div>

	{#if dragging && rect.width > 0 && rect.height > 0}
		<div class="picker-scrim"></div>
		<div
			class="picker-selection"
			style={`left: ${rect.x}px; top: ${rect.y}px; width: ${rect.width}px; height: ${rect.height}px;`}
		>
			<span class="picker-size">{Math.round(rect.width)} × {Math.round(rect.height)}</span>
			{#each ["nw", "ne", "sw", "se"] as corner (corner)}
				<span class="picker-handle" data-corner={corner}></span>
			{/each}
		</div>
	{/if}
</div>

<style>
	.picker-root {
		position: fixed;
		inset: 0;
		overflow: hidden;
		background: color-mix(in oklab, var(--accent) 6%, transparent);
		cursor: crosshair;
	}

	.picker-frame {
		position: absolute;
		inset: 0;
		border: 2px solid #2f7cf6;
		pointer-events: none;
	}

	.picker-chip {
		position: absolute;
		top: 8px;
		left: 8px;
		padding: 4px 8px;
		border-radius: 4px;
		background: #2f7cf6;
		color: #fff;
		font-size: 12px;
		font-weight: 500;
		line-height: 1.4;
		pointer-events: none;
	}

	.picker-scrim {
		position: absolute;
		inset: 0;
		background: rgb(0 0 0 / 38%);
		pointer-events: none;
	}

	.picker-selection {
		position: absolute;
		border: 1px solid #2f7cf6;
		box-shadow: 0 0 0 1px rgb(255 255 255 / 65%);
		pointer-events: none;
	}

	.picker-size {
		position: absolute;
		top: 6px;
		left: 6px;
		padding: 2px 6px;
		border-radius: 4px;
		background: rgb(0 0 0 / 55%);
		color: #fff;
		font-size: 11px;
		font-weight: 500;
		white-space: nowrap;
	}

	.picker-handle {
		position: absolute;
		width: 8px;
		height: 8px;
		border: 1px solid #2f7cf6;
		border-radius: 2px;
		background: #fff;
	}

	.picker-handle[data-corner="nw"] {
		top: -4px;
		left: -4px;
	}

	.picker-handle[data-corner="ne"] {
		top: -4px;
		right: -4px;
	}

	.picker-handle[data-corner="sw"] {
		bottom: -4px;
		left: -4px;
	}

	.picker-handle[data-corner="se"] {
		bottom: -4px;
		right: -4px;
	}
</style>
