import type { Episode, Season } from "./types";

// What has been watched of a show, and how far.

export const lengthOf = (e: Episode) => e.runtimeSeconds || (e.runtimeMinutes ?? 0) * 60;
export const minutesOf = (e: Episode) => Math.round(lengthOf(e) / 60) || (lengthOf(e) > 0 ? 1 : 0);
export const halfway = (e: Episode) => !e.isPlayed && e.playbackPositionSeconds > 0;
/** Where playing it starts. */
export const startOf = (e: Episode) => (halfway(e) ? e.playbackPositionSeconds : 0);
/** How much of it has been watched, 0..1. */
export const shareOf = (e: Episode) => (e.isPlayed ? 1 : halfway(e) && lengthOf(e) ? Math.min(e.playbackPositionSeconds / lengthOf(e), 1) : 0);
export const minutesLeft = (e: Episode) => Math.max(1, Math.round((lengthOf(e) - e.playbackPositionSeconds) / 60));

/** "4", or "4–5" for a file that holds two. */
export const numberOf = (e: Episode) => (e.episodeNumberEnd && e.episodeNumberEnd > e.episodeNumber ? `${e.episodeNumber}–${e.episodeNumberEnd}` : String(e.episodeNumber));

export const seenIn = (s: Season) => s.episodes.filter((e) => e.isPlayed).length;
export const touched = (list: readonly Episode[]) => list.some((e) => e.isPlayed || e.playbackPositionSeconds > 0);

/**
 * How far one has come in a season, in episodes (2.5 = half of the third).
 * It ends where playing goes on; in other seasons after the last one seen.
 */
export function levelOf({ episodes }: Season, next: Episode | null): number | null {
  const at = episodes.findIndex((e) => e.id === next?.id);
  const level = at >= 0 && !next!.isPlayed ? at + shareOf(next!) : 0;
  const last = level || episodes.reduce((a, e, i) => (shareOf(e) > 0 ? i + shareOf(e) : a), 0);
  return last > 0 ? last : null;
}
