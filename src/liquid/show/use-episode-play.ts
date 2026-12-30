"use client";

import { useCallback } from "react";
import type { Player } from "@/lib/external-player";
import { usePlayback } from "../detail/use-play";
import { startOf } from "./episodes";
import type { Episode, ShowBookmark } from "./types";

export const episodePage = (id: string, t?: number) => `/tv/episodes/${id}/play${t === undefined ? "" : `?t=${Math.floor(t)}`}`;

/** Also says whether the 360° view was on. */
export const bookmarkPage = (b: ShowBookmark) => {
  const v = b.viewState;
  return `${episodePage(b.episodeId, b.timestampSeconds)}&vs=${v ? `${v.lon.toFixed(2)},${v.lat.toFixed(2)},${v.fov.toFixed(0)}` : "off"}`;
};

/** Episodes in the default player, or in the one named, just this once. */
export function useEpisodePlay(next: Episode | null) {
  const { start, ...rest } = usePlayback(next && episodePage(next.id));
  /** Goes on where it was left; `from` starts elsewhere. */
  const play = useCallback(
    (e: Episode, player?: Player, from = startOf(e)) => start({ page: episodePage(e.id, from), api: `/api/tv/episodes/${e.id}`, at: { t: from } }, player),
    [start],
  );
  const playMark = useCallback((b: ShowBookmark) => start({ page: bookmarkPage(b), api: `/api/tv/episodes/${b.episodeId}`, at: { t: b.timestampSeconds } }), [start]);
  return { ...rest, play, playMark };
}
