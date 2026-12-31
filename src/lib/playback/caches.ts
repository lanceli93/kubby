import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { tvEpisodes } from "@/lib/db/schema";
import { removeSubtitleCache } from "@/lib/subtitles";
import { removePreviews } from "./previews";

/** What playing it has left in the cache folder: call when a film or episode is deleted. */
export async function removePlaybackCaches(id: string): Promise<void> {
  await Promise.all([removeSubtitleCache(id), removePreviews(id)]);
}

/** For a whole show; to be asked for before its episodes are deleted. */
export const episodeIds = (showId: string) => db.select({ id: tvEpisodes.id }).from(tvEpisodes).where(eq(tvEpisodes.showId, showId)).all().map((e) => e.id);
