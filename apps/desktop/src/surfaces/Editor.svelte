<script lang="ts">
	import { onMount } from "svelte";
	import { getCurrentWindow } from "@tauri-apps/api/window";
	import mark from "../assets/brand/recordly-mark.svg";
	import { getCoreInfo, isTauri } from "../lib/bridge";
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
	let coreVersion = $state("0.1.0");

	onMount(() => {
		if (!tauriWindow) return;
		void tauriWindow
			.isMaximized()
			.then((value) => {
				maximized = value;
			})
			.catch(() => undefined);
		void getCoreInfo()
			.then((info) => {
				coreVersion = info.version;
			})
			.catch(() => undefined);
	});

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

	const foundations = [
		{
			label: "Shell",
			value: "Tauri 2",
			detail: "Rust process, no Electron runtime",
		},
		{
			label: "Windows",
			value: "9 surfaces",
			detail: "Reference geometry, transparency and tray",
		},
		{
			label: "Engine",
			value: "WebView2",
			detail: "Chromium on Windows",
		},
		{
			label: "Design",
			value: "Parity tokens",
			detail: "DM Sans + Recordly dark theme",
		},
	];
</script>

<svelte:head>
	<title>Recordly</title>
</svelte:head>

<div class="app-shell">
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
						<rect
							x="2.2"
							y="3.2"
							width="4.6"
							height="4.6"
							rx="1"
							fill="none"
							stroke="currentColor"
							stroke-width="1.1"
						/>
						<path
							d="M3.6 3.2V2.4c0-.5.4-.9.9-.9h3.1c.5 0 .9.4.9.9v3.1c0 .5-.4.9-.9.9h-.8"
							fill="none"
							stroke="currentColor"
							stroke-width="1.1"
						/>
					</svg>
				{:else}
					<svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
						<rect
							x="2.2"
							y="2.2"
							width="5.6"
							height="5.6"
							rx="1"
							fill="none"
							stroke="currentColor"
							stroke-width="1.2"
						/>
					</svg>
				{/if}
			</button>
			<button
				class="window-control"
				type="button"
				aria-label="Close"
				data-close="true"
				onclick={close}
			>
				<svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
					<path
						d="m2.6 2.6 4.8 4.8M7.4 2.6 2.6 7.4"
						stroke="currentColor"
						stroke-width="1.2"
						stroke-linecap="round"
					/>
				</svg>
			</button>
		</div>
	</header>

	<main class="flex min-h-0 flex-1 items-center justify-center px-8 py-10">
		<section class="w-full max-w-[820px]">
			<div
				class="mb-7 inline-flex items-center gap-2 rounded-full border border-border/70 bg-surface/50 px-3 py-1.5 text-[11px] font-medium tracking-[0.14em] text-muted uppercase"
			>
				<span class="size-1.5 rounded-full bg-accent"></span>
				Phase 1 · Windows
			</div>

			<div class="mb-8 flex items-start gap-5">
				<div
					class="brand-frame grid size-[74px] shrink-0 place-items-center rounded-[22px] border border-white/10 bg-surface/80 shadow-[0_24px_60px_-30px_rgba(0,111,238,0.9)]"
				>
					<img src={mark} alt="Recordly" class="size-10" draggable="false" />
				</div>
				<div>
					<h1 class="text-[32px] leading-[1.1] font-medium tracking-[-0.04em] text-foreground">
						Recordly, rebuilt on Tauri.
					</h1>
					<p class="mt-2 max-w-[620px] text-[14px] leading-6 text-muted">
						Same design language, same features, a fraction of the runtime. The Electron and React
						layers are gone; the recording and editing experience stays.
					</p>
				</div>
			</div>

			<div class="grid grid-cols-2 gap-3">
				{#each foundations as item (item.label)}
					<div class="status-tile flex items-start gap-3 px-4 py-3.5">
						<span class="mt-1 grid size-5 shrink-0 place-items-center rounded-full bg-accent/15">
							<svg width="11" height="11" viewBox="0 0 12 12" aria-hidden="true">
								<path
									d="m2.4 6.2 2.2 2.2 4.8-4.8"
									fill="none"
									stroke="currentColor"
									stroke-width="1.6"
									stroke-linecap="round"
									stroke-linejoin="round"
									class="text-accent"
								/>
							</svg>
						</span>
						<div class="min-w-0">
							<div class="flex items-baseline gap-2">
								<span class="text-[11px] font-medium tracking-[0.1em] text-muted uppercase">
									{item.label}
								</span>
								<span class="text-[13px] font-medium text-foreground">{item.value}</span>
							</div>
							<p class="mt-1 text-[12px] leading-5 text-muted/80">{item.detail}</p>
						</div>
					</div>
				{/each}
			</div>

			<div
				class="mt-4 flex items-center justify-between gap-4 rounded-[14px] border border-border/60 bg-surface/35 px-4 py-3"
			>
				<div class="flex items-center gap-3">
					<span class="text-[11px] font-medium tracking-[0.1em] text-muted uppercase">Next</span>
					<span class="text-[12px] text-foreground/80">
						Window manager → recording pipeline → editor
					</span>
				</div>
				<span class="text-[11px] font-medium text-muted">2.0.0</span>
			</div>
		</section>
	</main>

	<footer
		class="flex h-9 items-center justify-between border-t border-border/50 px-4 text-[11px] text-muted/70"
	>
		<span>Reference build: E:\Recordly · rewrite branch: rewrite/tauri</span>
		<span>Tauri 2 · Svelte 5 · core {coreVersion} · Windows</span>
	</footer>
</div>
