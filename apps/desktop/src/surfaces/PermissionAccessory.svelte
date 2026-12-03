<script lang="ts">
	import icon from "../assets/brand/recordlymac-512.png";
	import Icon from "../lib/Icon.svelte";
	import { closeWindow, isTauri } from "../lib/bridge";

	const params = new URLSearchParams(window.location.search);
	const permission = params.get("permission") === "screen" ? "Screen Recording" : "Accessibility";
	const applicationLabel = `Recordly ${permission}`;

	function close() {
		if (isTauri()) {
			void closeWindow("permission-accessory");
		} else {
			window.close();
		}
	}
</script>

<div class="accessory-root launch-theme">
	<div class="accessory-card">
		<div class="accessory-header">
			<button class="launch-button accessory-back" type="button" onclick={close}>
				<Icon name="arrowLeft" size={16} />
				Back
			</button>
			<img src={icon} alt="" class="accessory-mark" draggable="false" />
		</div>

		<h1>Drag to System Settings</h1>

		<button
			class="accessory-drag"
			type="button"
			aria-label={`Drag ${applicationLabel} to System Settings`}
		>
			<img src={icon} alt="" class="accessory-app-icon" draggable="false" />
			<span>{applicationLabel}</span>
			<Icon name="dotsVertical" size={18} />
		</button>

		<p class="accessory-help">
			Drag the Recordly icon into the {permission} list above, then turn it on.
		</p>
	</div>
</div>

<style>
	.accessory-root {
		width: 100%;
		height: 100%;
		padding: 8px;
		box-sizing: border-box;
		background: transparent;
	}

	.accessory-card {
		display: flex;
		height: 100%;
		flex-direction: column;
		gap: 12px;
		padding: 20px;
		border: 1px solid color-mix(in oklab, var(--foreground) 10%, transparent);
		border-radius: 24px;
		background: var(--background);
		box-shadow: 0 10px 15px -3px rgb(0 0 0 / 10%), 0 4px 6px -4px rgb(0 0 0 / 10%);
		box-sizing: border-box;
	}

	.accessory-header {
		display: flex;
		align-items: center;
		justify-content: space-between;
	}

	.accessory-back {
		height: 28px;
		margin-left: -8px;
		padding-inline: 8px;
		color: var(--muted);
		font-size: 12px;
	}

	.accessory-mark {
		width: 24px;
		height: 24px;
	}

	.accessory-card h1 {
		margin: 0;
		font-size: 16px;
		font-weight: 600;
		letter-spacing: -0.01em;
		line-height: 1.3;
	}

	.accessory-drag {
		display: flex;
		width: 100%;
		align-items: center;
		gap: 12px;
		height: 56px;
		padding-inline: 12px;
		border: 0;
		border-radius: 12px;
		background: var(--default);
		color: var(--foreground);
		font-family: inherit;
		font-size: 14px;
		font-weight: 500;
		cursor: grab;
	}

	.accessory-drag:active {
		cursor: grabbing;
	}

	.accessory-drag > span {
		min-width: 0;
		flex: 1;
		overflow: hidden;
		text-align: left;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.accessory-app-icon {
		width: 36px;
		height: 36px;
		flex-shrink: 0;
	}

	.accessory-help {
		margin: 0;
		color: var(--muted);
		font-size: 12px;
		line-height: 1.6;
	}
</style>
