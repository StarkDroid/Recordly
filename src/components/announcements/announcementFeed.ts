import { BUNDLED_ANNOUNCEMENT_FEED } from "@/content/announcements";
import {
	readAnnouncementImpressionCounts,
	readDismissedAnnouncementIds,
} from "@/lib/announcementState";
import {
	type Announcement,
	type AnnouncementAudience,
	parseAnnouncementFeed,
	selectAnnouncements,
} from "@/lib/announcements";

export interface LoadedAnnouncements {
	/** Eligible announcements for the audience, best first. */
	announcements: Announcement[];
	/** Popup aspect ratio from the remote feed, falling back to the bundled one. */
	aspectRatio: string | undefined;
}

/**
 * Loads the bundled and remote announcement feeds and selects what the
 * audience may see right now. Shared by the banner, the notifications and the
 * dialog so they never disagree about eligibility.
 */
export async function loadAnnouncementFeed(
	audience: AnnouncementAudience,
): Promise<LoadedAnnouncements> {
	const dismissedIds = new Set(readDismissedAnnouncementIds());
	const impressionCounts = readAnnouncementImpressionCounts();
	const [appVersion, remoteFeed] = await Promise.all([
		window.electronAPI.getAppVersion().catch(() => "0.0.0"),
		window.electronAPI.getAnnouncements().catch(() => null),
	]);
	const parsedRemoteFeed = parseAnnouncementFeed(remoteFeed);

	return {
		announcements: selectAnnouncements({
			bundled: BUNDLED_ANNOUNCEMENT_FEED.announcements,
			remote: parsedRemoteFeed.announcements,
			dismissedIds,
			impressionCounts,
			appVersion,
			audience,
		}),
		aspectRatio:
			parsedRemoteFeed.settings.aspectRatio ?? BUNDLED_ANNOUNCEMENT_FEED.settings.aspectRatio,
	};
}
