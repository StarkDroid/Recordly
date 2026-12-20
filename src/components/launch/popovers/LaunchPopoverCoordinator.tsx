import {
	createContext,
	type ReactNode,
	useCallback,
	useContext,
	useEffect,
	useMemo,
	useState,
} from "react";

interface LaunchPopoverCoordinatorValue {
	openId: string | null;
	requestOpen: (id: string) => void;
	requestClose: (id: string) => void;
	isOpen: (id: string) => boolean;
}

const LaunchPopoverCoordinatorContext = createContext<LaunchPopoverCoordinatorValue | null>(null);

export function LaunchPopoverCoordinatorProvider({ children }: { children: ReactNode }) {
	const [openId, setOpenId] = useState<string | null>(null);

	const requestOpen = useCallback((id: string) => {
		setOpenId(id);
	}, []);

	const requestClose = useCallback((id: string) => {
		setOpenId((currentId) => (currentId === id ? null : currentId));
	}, []);

	const isOpen = useCallback((id: string) => openId === id, [openId]);

	useEffect(() => {
		const handleBlur = () => setOpenId(null);
		window.addEventListener("blur", handleBlur);
		return () => window.removeEventListener("blur", handleBlur);
	}, []);

	const value = useMemo(
		() => ({
			openId,
			requestOpen,
			requestClose,
			isOpen,
		}),
		[isOpen, openId, requestClose, requestOpen],
	);

	return (
		<LaunchPopoverCoordinatorContext.Provider value={value}>
			{children}
		</LaunchPopoverCoordinatorContext.Provider>
	);
}

export function useLaunchPopoverCoordinator() {
	const context = useContext(LaunchPopoverCoordinatorContext);
	if (!context) {
		throw new Error(
			"useLaunchPopoverCoordinator must be used within LaunchPopoverCoordinatorProvider",
		);
	}
	return context;
}

/**
 * Open state and change handler for one HUD popover. Only one popover is open
 * at a time, and a disabled trigger cannot open one.
 */
export function useHudPopoverState(id: string, disabled?: boolean) {
	const { isOpen, requestOpen, requestClose } = useLaunchPopoverCoordinator();
	return {
		open: isOpen(id),
		onOpenChange: (nextOpen: boolean) => {
			if (!nextOpen) {
				requestClose(id);
				return;
			}
			if (disabled) {
				return;
			}
			requestOpen(id);
		},
		close: () => requestClose(id),
	};
}
