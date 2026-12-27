"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { fetchOk } from "@/components/shared/use-error-toast";
import { useUserPreferences } from "@/hooks/use-user-preferences";
import { chosenPlayer, externalPlayer, launchExternal } from "@/lib/external-player";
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

export type Notice = { text: string; good: boolean; link?: { href: string; label: string } } | null;

export function usePlay(movie: Movie | null) {
  const router = useRouter();
  const client = useQueryClient();
  const t = useTranslations("movies");
  const ts = useTranslations("settings");
  const tm = useTranslations("metadata");
  const { data: prefs } = useUserPreferences();
  const [leaving, setLeaving] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const timer = useRef(0);
  const id = movie?.id;

  const player = chosenPlayer(prefs);
  const external = !!externalPlayer(prefs);
  const mode = prefs?.externalPlayerMode;

  const tell = useCallback((n: Notice, ms = 3000) => {
    clearTimeout(timer.current);
    setNotice(n);
    if (n) timer.current = window.setTimeout(() => setNotice(null), ms);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);

  // coming back from the player: shade the picture for the words again
  useEffect(() => void getStage().setScrim(1), []);
  useEffect(() => {
    if (id && !external) router.prefetch(`/movies/${id}/play`);
  }, [id, external, router]);

  const launch = useCallback(
    async (at: PlayAt) => {
      try {
        await launchExternal(player!, mode, id!, at);
        tell({ text: t("launchedIn", { player: player! }), good: true });
      } catch {
        tell({ text: t("externalPlayerFailed"), good: false });
      }
    },
    [id, mode, player, t, tell],
  );

  const play = useCallback(
    (at: PlayAt = {}) => {
      if (!id) return;
      if (external) {
        void launch(at);
        return;
      }
      // words go first, the shade lifts off the picture, then the player opens
      setLeaving(true);
      void getStage().setScrim(0).then(() => router.push(playHref(id, at)));
    },
    [id, external, launch, router],
  );

  /** Send films to the desktop player, or back to this one. */
  const toggleExternal = useCallback(async () => {
    if (!player) {
      tell({ text: t("configureExternalPlayer"), good: false, link: { href: "/preferences/playback", label: ts("playback") } }, 5000);
      return;
    }
    try {
      await fetchOk("/api/settings/personal-metadata", {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ externalPlayerEnabled: !external }),
      });
      await client.invalidateQueries({ queryKey: ["userPreferences"] });
    } catch {
      tell({ text: tm("saveFailed"), good: false });
    }
  }, [player, external, client, t, tm, ts, tell]);

  return useMemo(() => ({ play, leaving, player, external, toggleExternal, notice, tell }), [play, leaving, player, external, toggleExternal, notice, tell]);
}

export type Play = ReturnType<typeof usePlay>;
