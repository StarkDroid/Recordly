import { lazy, type ReactElement, Suspense } from "react";
import type { ProjectLibraryEntry } from "../../video-editor/ProjectBrowserDialog";
import { useHudPopoverState } from "./LaunchPopoverCoordinator";
import { HudPopover } from "./PopoverScaffold";

const ProjectBrowserDialog = lazy(() => import("../../video-editor/ProjectBrowserDialog"));

const POPOVER_ID = "projects";

export function ProjectPopover({
	trigger,
	entries,
	onOpenProject,
}: {
	trigger: ReactElement;
	entries: ProjectLibraryEntry[];
	onOpenProject: (projectPath: string) => void;
}) {
	const { open, onOpenChange, close } = useHudPopoverState(POPOVER_ID);

	return (
		<HudPopover open={open} onOpenChange={onOpenChange} trigger={trigger} align="center">
			<Suspense fallback={null}>
				<ProjectBrowserDialog
					open={open}
					onOpenChange={(nextOpen) => {
						if (!nextOpen) close();
					}}
					entries={entries}
					renderMode="inline"
					onOpenProject={(path) => {
						onOpenProject(path);
						close();
					}}
				/>
			</Suspense>
		</HudPopover>
	);
}
