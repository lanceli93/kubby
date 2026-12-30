"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams, usePathname, useSearchParams } from "next/navigation";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { PlayerScreen, type VrLayout } from "@/components/player/player-screen";
import { inOrder } from "@/lib/tv/next-episode";

interface Episode {
  id: string;
  title?: string | null;
  showId: string;
  showTitle?: string | null;
  seasonNumber: number;
  episodeNumber: number;
  userData?: { playbackPositionSeconds?: number; vrLayout?: VrLayout | null };
}

interface Show {
  seasons?: { episodes: { id: string; seasonNumber: number; episodeNumber: number }[] }[];
}

const PATH = /^\/tv\/episodes\/([^/]+)\/play$/;

const getJson = async <T,>(url: string): Promise<T> => {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return r.json();
};

/**
 * Going from one episode to the next only changes the address, not the page:
 * the player stays in fullscreen and keeps its volume and speed.
 */
export default function EpisodePlayerPage() {
  const params = useParams<{ id: string }>();
  const id = usePathname().match(PATH)?.[1] ?? params.id;
  const searchParams = useSearchParams();
  const client = useQueryClient();
  const t = useTranslations("tvWall");
  const api = `/api/tv/episodes/${id}`;
  const [moved, setMoved] = useState(false); // came here from another episode

  // read once per visit: a new position halfway would start the video over
  const { data: episode } = useQuery<Episode>({
    queryKey: ["tv-episode-player", id],
    queryFn: () => getJson(api),
    staleTime: Infinity,
    gcTime: 0,
    placeholderData: keepPreviousData,
  });
  const ready = episode?.id === id;
  const showId = episode?.showId;
  const { data: show } = useQuery<Show>({ queryKey: ["tv-show", showId], queryFn: () => getJson(`/api/tv/${showId}`), enabled: !!showId });

  const [previous, next] = useMemo(() => {
    const all = inOrder(show?.seasons?.flatMap((s) => s.episodes) ?? []);
    const i = all.findIndex((e) => e.id === id);
    return i < 0 ? [] : [all[i - 1], all[i + 1]];
  }, [show, id]);

  const open = (e: { id: string } | undefined) =>
    e ? () => {
      setMoved(true);
      window.history.replaceState(null, "", `/tv/episodes/${e.id}/play`); // Next follows
    } : null;

  /** What was watched shows up on the wall and on the page of the show. */
  const refresh = useCallback(() => {
    void client.invalidateQueries({ queryKey: ["tv-next-up"] });
    if (showId) void client.invalidateQueries({ queryKey: ["tv-show", showId] });
  }, [client, showId]);
  useEffect(() => refresh, [refresh]); // also when left with the browser's back button

  const at = searchParams.get("t");
  const place = episode && t("place", { season: episode.seasonNumber, episode: episode.episodeNumber });
  return (
    <PlayerScreen
      id={id}
      api={api}
      bookmarksKey={["tv-episode-bookmarks", id]}
      ready={ready}
      title={[episode?.showTitle, place, episode?.title].filter(Boolean).join(" · ")}
      startAt={(at ? parseInt(at, 10) : episode?.userData?.playbackPositionSeconds) || 0}
      vrLayout={episode?.userData?.vrLayout}
      autoPlay={moved}
      previous={open(previous)}
      next={open(next)}
      onLeft={refresh}
      onEnded={(save, rewind) => {
        const played = fetch(`${api}/user-data`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ isPlayed: true }) }).catch(() => {});
        void Promise.all([save({ seconds: 0 }), played]).then(refresh);
        if (!next) return;
        rewind();
        open(next)!();
      }}
    />
  );
}
