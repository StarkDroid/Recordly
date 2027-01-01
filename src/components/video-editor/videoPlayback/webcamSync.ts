import { clampMediaTimeToDuration } from "@/lib/mediaTiming";

const HAVE_CURRENT_DATA_READY_STATE = 2;

/** Standalone uploads follow the project clock. Paired captures follow screen edits. */
export function webcamReferenceSeconds(
	loop: boolean | undefined,
	sourceSeconds: number,
	timelineSeconds: number,
): number {
	return loop ? timelineSeconds : sourceSeconds;
}

/**
 * Maps the editor timeline time to the corresponding webcam media timestamp,
 * accounting for the webcam start offset and whether the footage repeats.
 */
export function getWebcamMediaTargetTimeSeconds({
	currentTime,
	webcamDuration,
	timeOffsetMs,
	loop,
}: {
	currentTime: number;
	webcamDuration?: number | null;
	timeOffsetMs?: number | null;
	loop?: boolean;
}): number {
	const safeOffsetMs = Number.isFinite(timeOffsetMs) ? (timeOffsetMs ?? 0) : 0;
	const shiftedTime = currentTime - safeOffsetMs / 1000;
	if (loop && webcamDuration != null && Number.isFinite(webcamDuration) && webcamDuration > 0) {
		return Math.max(0, shiftedTime) % webcamDuration;
	}
	return clampMediaTimeToDuration(shiftedTime, webcamDuration);
}

export const getWebcamPreviewTargetTimeSeconds = getWebcamMediaTargetTimeSeconds;

const RECORDED_VIDEO_STEM = /^recording-(\d+)$/;
const RECORDED_WEBCAM_STEM = /^recording-(\d+)-webcam$/;
// Native screen capture and the renderer each stamp their own start time, so
// paired files normally differ by a few milliseconds (and at most a startup delay).
const RECORDED_PAIR_MAX_START_SKEW_MS = 60_000;

/** Older projects only identify recorded webcam footage by its paired filename. */
export function shouldLoopWebcamSource(
	videoPath: string | null,
	webcamPath: string | null,
	timeOffsetMs = 0,
): boolean {
	if (!videoPath || !webcamPath || timeOffsetMs !== 0) return false;
	const stem = (path: string) => path.replace(/\\/g, "/").replace(/\.[^./]+$/, "");
	const filename = (path: string) => path.slice(path.lastIndexOf("/") + 1);
	const directory = (path: string) => path.slice(0, path.lastIndexOf("/"));
	const videoStem = stem(videoPath);
	const webcamStem = stem(webcamPath);
	// Newer recordings name the screen and webcam from separate clocks. Both live
	// in the recordings folder with nearly identical start timestamps.
	if (directory(videoStem) === directory(webcamStem)) {
		const videoMatch = RECORDED_VIDEO_STEM.exec(filename(videoStem));
		const webcamMatch = RECORDED_WEBCAM_STEM.exec(filename(webcamStem));
		if (
			videoMatch &&
			webcamMatch &&
			Math.abs(Number(videoMatch[1]) - Number(webcamMatch[1])) <=
				RECORDED_PAIR_MAX_START_SKEW_MS
		)
			return false;
	}
	// iOS pairs use the session directory name because the movie stem can change after muxing.
	const videoDirectory = directory(videoStem);
	const sessionName = filename(videoDirectory);
	if (
		sessionName.startsWith("ios-") &&
		(filename(videoStem) === "source-video" || filename(videoStem) === "recording") &&
		(webcamStem === `${videoDirectory}/${sessionName}-webcam` ||
			webcamStem === `${videoDirectory}/${sessionName}-recovered-webcam`)
	)
		return false;
	return webcamStem !== videoStem && filename(webcamStem) !== `${filename(videoStem)}-webcam`;
}

export function isWebcamMediaSynchronized({
	currentTime,
	targetTime,
	readyState,
	isSeeking,
	toleranceSeconds = 0.12,
}: {
	currentTime: number;
	targetTime: number;
	readyState: number;
	isSeeking: boolean;
	toleranceSeconds?: number;
}): boolean {
	return (
		readyState >= HAVE_CURRENT_DATA_READY_STATE &&
		!isSeeking &&
		Math.abs(currentTime - targetTime) <= toleranceSeconds
	);
}

/**
 * Decides whether the webcam media element needs a corrective seek for the
 * current preview frame, while avoiding repeated seeks during active media seeks.
 */
export function shouldSeekWebcamMedia({
	desiredTime,
	isPlaying,
	isSeeking,
	previousTimelineTime,
	timelineTime,
	webcamCurrentTime,
}: {
	desiredTime: number;
	isPlaying: boolean;
	isSeeking: boolean;
	previousTimelineTime: number | null;
	timelineTime: number;
	webcamCurrentTime: number;
}): boolean {
	if (isSeeking) {
		return false;
	}

	if (desiredTime === 0) return webcamCurrentTime !== 0;

	const timelineJumped =
		previousTimelineTime === null || Math.abs(timelineTime - previousTimelineTime) > 0.25;
	const driftThreshold = isPlaying ? 0.35 : 0.01;

	return timelineJumped || Math.abs(webcamCurrentTime - desiredTime) > driftThreshold;
}

/** Missing ranges means an original recording; an empty list means no webcam frames. */
export function isWebcamVisibleAtTime(
	webcam:
		| { hideAfterMs?: number; visibleRanges?: { startMs: number; endMs: number }[] }
		| undefined,
	sourceMs: number,
	timelineMs: number,
): boolean {
	// The inspector stores whole milliseconds, even when paused on a fractional frame.
	if (webcam?.hideAfterMs !== undefined && Math.round(timelineMs) >= webcam.hideAfterMs)
		return false;
	return (
		!webcam?.visibleRanges ||
		webcam.visibleRanges.some(({ startMs, endMs }) => sourceMs >= startMs && sourceMs < endMs)
	);
}
