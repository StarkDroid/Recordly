import packageInfo from "../../../../package.json";

/** Shows the packaged app version at the bottom of the Home sidebar. */
export function AppVersionLabel({ className = "" }: { className?: string }) {
	return (
		<p
			className={`select-text text-center text-[11px] font-medium tabular-nums text-muted-foreground/70 ${className}`}
		>
			v{packageInfo.version}
		</p>
	);
}
