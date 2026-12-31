"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import type { Player } from "@/lib/external-player";
import { useLaunch } from "@/liquid/player/use-launch";
import { usePlayer } from "@/liquid/player/use-player";
import { getStage } from "@/liquid/stage/liquid-stage";
import type { Bookmark, Movie } from "./types";

export interface PlayAt {
  disc?: number | null;
  /** Seconds into that disc; omit to let the player resume. */
  t?: number;
  view?: Bookmark["viewState"];
  /** From a bookmark: also says whether the 360° view was on. */
  bookmark?: boolean;
}

/** Same parameters the player has always read. */
export function playHref(id: string, at: PlayAt = {}): string {
  const p: string[] = [];
  if (at.disc && (at.disc > 1 || at.t !== undefined)) p.push(`disc=${at.disc}`);
  if (at.t !== undefined) p.push(`t=${Math.floor(at.t)}`);
  if (at.bookmark) p.push(at.view ? `vs=${at.view.lon.toFixed(2)},${at.view.lat.toFixed(2)},${at.view.fov.toFixed(0)}` : "vs=off");
  return `/movies/${id}/play${p.length ? `?${p.join("&")}` : ""}`;
}

export const bookmarkAt = (b: Bookmark): PlayAt => ({ disc: b.discNumber ?? 1, t: b.timestampSeconds, view: b.viewState, bookmark: true });

/** Something to start: its page here, its address for desktop players, and where. */
export interface Target {
  page: string;
  /** See launchExternal. */
  api: string;
  at: { disc?: number | null; t?: number };
}

/** Starts films and episodes in the chosen player. `likely` is the page to have ready. */
export function usePlayback(likely: string | null) {
  const router = useRouter();
  const tm = useTranslations("metadata");
  const [leaving, setLeaving] = useState(false);
  const choice = usePlayer();
  const { launch, tell, notice } = useLaunch();
  const { current } = choice;
  // coming back from the player: shade the picture for the words again
  useEffect(() => void getStage().setScrim(1), []);
  useEffect(() => {
    if (likely && current === "web") router.prefetch(likely);
  }, [likely, current, router]);

  /** In the default player, or in the one named, just this once. */
  const start = useCallback(
    ({ page, api, at }: Target, player: Player = current) => {
      const here = () => {
        // words go first, the shade lifts off the picture, then the player opens
        setLeaving(true);
        void getStage().setScrim(0).then(() => router.push(page));
      };
      if (player === "web") here();
      else void launch(player, api, at, here);
    },
    [current, launch, router],
  );
  const notSaved = useCallback(() => tell({ text: tm("saveFailed"), good: false }), [tell, tm]);

  return useMemo(() => ({ start, leaving, choice, notice, notSaved }), [start, leaving, choice, notice, notSaved]);
}

export function usePlay(movie: Movie | null) {
  const id = movie?.id;
  const { start, leaving, choice, notice, notSaved } = usePlayback(id ? `/movies/${id}/play` : null);
  const play = useCallback(
    (at: PlayAt = {}, player?: Player) => {
      if (id) start({ page: playHref(id, at), api: `/api/movies/${id}`, at }, player);
    },
    [id, start],
  );
  return useMemo(() => ({ play, leaving, choice, notice, notSaved }), [play, leaving, choice, notice, notSaved]);
}

export type Play = ReturnType<typeof usePlay>;
