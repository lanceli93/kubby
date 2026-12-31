// Which episode comes next. The "next up" list of the server follows the same rule.

interface Slot {
  seasonNumber: number;
  episodeNumber: number;
}

/** Specials (season 0) are extras: they come after everything else. */
const season = (e: Slot) => (e.seasonNumber > 0 ? e.seasonNumber : Number.MAX_SAFE_INTEGER);

/** Episodes in the order they are watched. */
export const inOrder = <E extends Slot>(episodes: readonly E[]): E[] =>
  [...episodes].sort((a, b) => season(a) - season(b) || a.episodeNumber - b.episodeNumber);

/** What "play" on a show means: the one left half-way, else the first unwatched one, else from the start. Null without episodes. */
export function nextEpisode<E extends Slot & { isPlayed: boolean; playbackPositionSeconds: number }>(episodes: readonly E[]): E | null {
  const list = inOrder(episodes);
  return list.find((e) => e.playbackPositionSeconds > 0 && !e.isPlayed) ?? list.find((e) => !e.isPlayed) ?? list[0] ?? null;
}
