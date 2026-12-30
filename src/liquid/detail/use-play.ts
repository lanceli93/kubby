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

export function usePlay(movie: Movie | null) {
  const router = useRouter();
  const tm = useTranslations("metadata");
  const [leaving, setLeaving] = useState(false);
  const choice = usePlayer();
  const { launch, tell, notice } = useLaunch();
  const { current } = choice;
  const id = movie?.id;

  // coming back from the player: shade the picture for the words again
  useEffect(() => void getStage().setScrim(1), []);
  useEffect(() => {
    if (id && current === "web") router.prefetch(`/movies/${id}/play`);
  }, [id, current, router]);

  /** In the default player, or in the one named, just this once. */
  const play = useCallback(
    (at: PlayAt = {}, player: Player = current) => {
      if (!id) return;
      const here = () => {
        // words go first, the shade lifts off the picture, then the player opens
        setLeaving(true);
        void getStage().setScrim(0).then(() => router.push(playHref(id, at)));
      };
      if (player === "web") here();
      else void launch(player, `/api/movies/${id}`, at, here);
    },
    [id, current, launch, router],
  );
  const notSaved = useCallback(() => tell({ text: tm("saveFailed"), good: false }), [tell, tm]);

  return useMemo(() => ({ play, leaving, choice, notice, notSaved }), [play, leaving, choice, notice, notSaved]);
}

export type Play = ReturnType<typeof usePlay>;
