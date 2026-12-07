<script lang="ts">
	import { onMount } from "svelte";
	import { startThemeSync } from "./lib/settings.svelte";
	import { getWindowType } from "./lib/windowType";
	import CapturePicker from "./surfaces/CapturePicker.svelte";
	import Countdown from "./surfaces/Countdown.svelte";
	import Editor from "./surfaces/Editor.svelte";
	import Hud from "./surfaces/Hud.svelte";
	import Onboarding from "./surfaces/Onboarding.svelte";
	import OnboardingIntro from "./surfaces/OnboardingIntro.svelte";
	import PermissionAccessory from "./surfaces/PermissionAccessory.svelte";
	import SourceSelector from "./surfaces/SourceSelector.svelte";
	import UpdateToast from "./surfaces/UpdateToast.svelte";

	const windowType = getWindowType();

	document.documentElement.dataset.windowType = windowType;

	const titles: Record<string, string> = {
		editor: "Recordly Editor",
		onboarding: "Welcome to Recordly",
	};

	const title = titles[windowType] ?? "Recordly";

	onMount(() => startThemeSync());
</script>

<svelte:head>
	<title>{title}</title>
</svelte:head>

{#if windowType === "hud-overlay"}
	<Hud />
{:else if windowType === "source-selector"}
	<SourceSelector />
{:else if windowType === "countdown"}
	<Countdown />
{:else if windowType === "update-toast"}
	<UpdateToast />
{:else if windowType === "capture-picker"}
	<CapturePicker />
{:else if windowType === "onboarding"}
	<Onboarding />
{:else if windowType === "onboarding-intro"}
	<OnboardingIntro />
{:else if windowType === "permission-accessory"}
	<PermissionAccessory />
{:else}
	<Editor />
{/if}
