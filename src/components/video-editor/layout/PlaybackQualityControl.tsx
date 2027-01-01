import { Label, Radio, RadioGroup } from "@heroui/react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { CaretDown, MonitorIcon } from "@/components/ui/icons";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useI18n } from "@/contexts/I18nContext";
import type { PlaybackResolutionSetting } from "../hooks/usePlaybackResolution";

const OPTIONS: Array<{
	value: PlaybackResolutionSetting;
	label: (t: ReturnType<typeof useI18n>["t"]) => string;
}> = [
	{ value: "auto", label: (t) => t("editing.auto", "Auto") },
	{ value: "1", label: (t) => t("editor.playback.fullResolution", "Full") },
	{ value: "0.5", label: () => "1/2" },
	{ value: "0.25", label: () => "1/4" },
];

export function PlaybackQualityControl({
	value,
	effectiveScale,
	disabled,
	onChange,
}: {
	value: PlaybackResolutionSetting;
	effectiveScale: number;
	disabled: boolean;
	onChange: (value: PlaybackResolutionSetting) => void;
}) {
	const { t } = useI18n();
	const [open, setOpen] = useState(false);
	const label = t("editor.playback.resolution", "Playback resolution");
	const quality = t("editor.playback.quality", "Quality");
	const selected = OPTIONS.find((option) => option.value === value) ?? OPTIONS[0];
	const automatic = value === "auto";
	const display = automatic
		? effectiveScale < 0.999
			? `${selected.label(t)} · ${Math.round(effectiveScale * 100)}%`
			: selected.label(t)
		: selected.label(t);

	return (
		<Popover open={open} onOpenChange={setOpen}>
			<PopoverTrigger asChild>
				<Button
					variant="ghost"
					size="sm"
					className="h-7 gap-1.5 px-2 text-xs"
					aria-label={`${label}: ${display}`}
					title={label}
					disabled={disabled}
				>
					<MonitorIcon className="h-3.5 w-3.5" />
					<span className="font-medium">
						{quality}: {display}
					</span>
					<CaretDown className="size-3" />
				</Button>
			</PopoverTrigger>
			<PopoverContent align="start" className="w-56 p-2" aria-label={label}>
				<RadioGroup
					aria-label={label}
					value={value}
					onChange={(next) => {
						if (next === "auto" || next === "1" || next === "0.5" || next === "0.25") {
							onChange(next);
							setOpen(false);
						}
					}}
					className="gap-0.5"
				>
					{OPTIONS.map((option) => (
						<Radio
							key={option.value}
							value={option.value}
							className="rounded-lg px-2 py-1.5 hover:bg-foreground/5"
						>
							<Radio.Content className="flex items-center gap-2">
								<Radio.Control>
									<Radio.Indicator />
								</Radio.Control>
								<Label className="text-xs font-medium">{option.label(t)}</Label>
							</Radio.Content>
						</Radio>
					))}
				</RadioGroup>
			</PopoverContent>
		</Popover>
	);
}
