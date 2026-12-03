<script lang="ts">
	import { icons, type IconName } from "./icons";

	let {
		name,
		size = 18,
		weight = "regular",
		class: className = "",
	}: {
		name: IconName;
		size?: number;
		weight?: "regular" | "bold" | "fill";
		class?: string;
	} = $props();

	const definition = $derived(icons[name]);
	const bold = $derived(weight === "bold" || weight === "fill");
	const paths = $derived(definition[bold ? "bold" : "linear"]);
</script>

<svg
	width={size}
	height={size}
	viewBox="0 0 24 24"
	fill={bold ? "currentColor" : "none"}
	stroke={bold ? "none" : "currentColor"}
	stroke-width={bold ? undefined : 1.5}
	stroke-linecap="round"
	stroke-linejoin="round"
	class={className}
	aria-hidden="true"
	focusable="false"
>
	{#each paths as path (path.d)}
		<path d={path.d} fill-rule={path.fillRule} clip-rule={path.fillRule} />
	{/each}
</svg>
