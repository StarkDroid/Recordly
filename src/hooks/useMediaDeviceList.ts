import { useEffect, useRef, useState } from "react";

export interface MediaInputDevice {
	deviceId: string;
	label: string;
	groupId: string;
}

interface UseMediaDeviceListOptions {
	enabled: boolean;
	/** Values that should retrigger enumeration (preferred device, label access, locale...). */
	deps: readonly unknown[];
	/** Enumerate devices. `isCurrent` reports whether this load is still the latest one. */
	load: (isCurrent: () => boolean) => Promise<MediaDeviceInfo[]>;
	/** Label shown when the browser withholds the device label. */
	labelForDevice: (device: MediaDeviceInfo, index: number) => string;
	/** Choose the selected device id for a fresh list, given the current selection. */
	selectDeviceId: (devices: MediaInputDevice[], currentDeviceId: string) => string;
	/** Human-readable message for a failed enumeration. */
	describeError: (error: unknown) => string;
	/** Console context for a failed enumeration. */
	errorContext: string;
}

/**
 * Shared device-enumeration state machine for the webcam and microphone
 * pickers: one in-flight load at a time, a devicechange listener, and
 * unmount safety.
 */
export function useMediaDeviceList({
	enabled,
	deps,
	load,
	labelForDevice,
	selectDeviceId,
	describeError,
	errorContext,
}: UseMediaDeviceListOptions) {
	const [devices, setDevices] = useState<MediaInputDevice[]>([]);
	const [selectedDeviceId, setSelectedDeviceId] = useState<string>("default");
	const [isLoading, setIsLoading] = useState(false);
	const [error, setError] = useState<string | null>(null);

	// Callers pass fresh closures every render; keep the effect keyed only on
	// the explicit deps while always running the latest logic.
	const latest = useRef({ load, labelForDevice, selectDeviceId, describeError, errorContext });
	latest.current = { load, labelForDevice, selectDeviceId, describeError, errorContext };

	useEffect(() => {
		if (!enabled) {
			return;
		}

		let mounted = true;
		let activeLoadId = 0;

		const loadDevices = async () => {
			const loadId = ++activeLoadId;
			const isCurrent = () => mounted && loadId === activeLoadId;

			try {
				setIsLoading(true);
				setError(null);

				const rawDevices = await latest.current.load(isCurrent);

				if (isCurrent()) {
					const nextDevices = rawDevices.map((device, index) => ({
						deviceId: device.deviceId,
						label: device.label || latest.current.labelForDevice(device, index),
						groupId: device.groupId,
					}));
					setDevices(nextDevices);
					setSelectedDeviceId((currentDeviceId) =>
						latest.current.selectDeviceId(nextDevices, currentDeviceId),
					);
				}
			} catch (error) {
				if (isCurrent()) {
					setError(latest.current.describeError(error));
					console.error(latest.current.errorContext, error);
				}
			} finally {
				if (isCurrent()) {
					setIsLoading(false);
				}
			}
		};

		void loadDevices();

		const handleDeviceChange = () => {
			void loadDevices();
		};

		navigator.mediaDevices.addEventListener("devicechange", handleDeviceChange);

		return () => {
			mounted = false;
			navigator.mediaDevices.removeEventListener("devicechange", handleDeviceChange);
		};
	}, [enabled, ...deps]);

	return {
		devices,
		selectedDeviceId,
		setSelectedDeviceId,
		isLoading,
		error,
	};
}
