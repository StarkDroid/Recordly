import { useI18n } from "@/contexts/I18nContext";
import { createInputDeviceLister } from "./inputDeviceLabels";
import { type MediaInputDevice, useMediaDeviceList } from "./useMediaDeviceList";

export type MicrophoneDevice = MediaInputDevice;

const listMicrophones = createInputDeviceLister("audioinput");

export function useMicrophoneDevices(enabled: boolean = true, preferredDeviceId?: string) {
	const { t } = useI18n();

	return useMediaDeviceList({
		enabled,
		deps: [preferredDeviceId, t],
		load: (isCurrent) =>
			listMicrophones(isCurrent, async () => {
				const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
				return () => stream.getTracks().forEach((track) => track.stop());
			}),
		labelForDevice: (device) =>
			t("notifications.microphone", "Microphone {{id}}", {
				id: device.deviceId.slice(0, 8),
			}),
		selectDeviceId: (devices, currentDeviceId) => {
			const normalizedPreferredDeviceId = preferredDeviceId ?? "default";
			if (devices.some((device) => device.deviceId === normalizedPreferredDeviceId)) {
				return normalizedPreferredDeviceId;
			}

			if (
				currentDeviceId !== "default" &&
				devices.some((device) => device.deviceId === currentDeviceId)
			) {
				return currentDeviceId;
			}

			return (
				devices.find((device) => device.deviceId !== "default")?.deviceId ??
				devices[0]?.deviceId ??
				"default"
			);
		},
		describeError: (error) =>
			error instanceof Error
				? error.message
				: t("notifications.microphoneDevicesFailed", "Failed to enumerate audio devices"),
		errorContext: "Error loading microphone devices:",
	});
}
