export type InputKind = "audioinput" | "videoinput";

export interface InputDevice {
	deviceId: string;
	label: string;
	groupId: string;
}

const caches: Record<InputKind, InputDevice[] | null> = {
	audioinput: null,
	videoinput: null,
};

function fallbackLabel(kind: InputKind, index: number) {
	return kind === "audioinput" ? `Microphone ${index + 1}` : `Camera ${index + 1}`;
}

async function readDevices(kind: InputKind): Promise<InputDevice[]> {
	const devices = await navigator.mediaDevices.enumerateDevices();
	return devices
		.filter((device) => device.kind === kind)
		.map((device, index) => ({
			deviceId: device.deviceId || `${kind}-${index}`,
			label: device.label || fallbackLabel(kind, index),
			groupId: device.groupId,
		}));
}

/**
 * Mirrors the reference lister: enumerate first, and only request a temporary
 * stream when the labels are blank and the caller allows a permission probe.
 */
export async function listInputDevices(
	kind: InputKind,
	requestLabels: boolean,
): Promise<InputDevice[]> {
	const cached = caches[kind];
	if (cached && cached.some((device) => device.label)) return cached;

	let devices = await readDevices(kind);
	if (!requestLabels || devices.some((device) => device.label)) {
		return devices;
	}

	let stream: MediaStream | undefined;
	try {
		stream =
			kind === "audioinput"
				? await navigator.mediaDevices.getUserMedia({ audio: true })
				: await navigator.mediaDevices.getUserMedia({ video: true });
		devices = await readDevices(kind);
	} catch {
		// Keep whatever labels the platform exposes without access.
	} finally {
		stream?.getTracks().forEach((track) => track.stop());
	}

	if (devices.some((device) => device.label)) caches[kind] = devices;
	return devices;
}

export function cachedInputDevices(kind: InputKind): InputDevice[] | null {
	return caches[kind];
}
