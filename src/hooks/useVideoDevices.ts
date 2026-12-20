import { useI18n } from "@/contexts/I18nContext";
import { createInputDeviceLister } from "./inputDeviceLabels";
import { type MediaInputDevice, useMediaDeviceList } from "./useMediaDeviceList";
import { acquireWebcamCapture } from "./webcamCapture";

export type VideoDevice = MediaInputDevice;

const listCameras = createInputDeviceLister("videoinput");

export function useVideoDevices(
	enabled: boolean,
	preferredDeviceId: string | undefined,
	canRequestLabels: boolean,
) {
	const { t } = useI18n();

	return useMediaDeviceList({
		enabled,
		deps: [preferredDeviceId, canRequestLabels, t],
		load: (isCurrent) =>
			listCameras(
				() => canRequestLabels && isCurrent(),
				async (stillRequested) => {
					try {
						return (
							await acquireWebcamCapture(
								preferredDeviceId,
								"device-labels",
								stillRequested,
							)
						).release;
					} catch (error) {
						if (
							!preferredDeviceId ||
							!(error instanceof DOMException) ||
							(error.name !== "OverconstrainedError" &&
								error.name !== "NotFoundError")
						) {
							throw error;
						}
						if (!stillRequested()) return undefined;
						return (
							await acquireWebcamCapture(undefined, "device-labels", stillRequested)
						).release;
					}
				},
			),
		labelForDevice: (_device, index) =>
			t("notifications.camera", "Camera {{index}}", { index: index + 1 }),
		selectDeviceId: (devices, currentDeviceId) => {
			if (
				preferredDeviceId &&
				devices.some((device) => device.deviceId === preferredDeviceId)
			) {
				return preferredDeviceId;
			}

			if (
				currentDeviceId !== "default" &&
				devices.some((device) => device.deviceId === currentDeviceId)
			) {
				return currentDeviceId;
			}

			return devices[0]?.deviceId ?? "default";
		},
		describeError: (error) =>
			error instanceof Error
				? error.message
				: t("notifications.cameraDevicesFailed", "Failed to enumerate video devices"),
		errorContext: "Error loading video devices:",
	});
}
