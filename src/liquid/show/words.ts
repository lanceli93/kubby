"use client";

import { useMemo } from "react";
import { useTranslations } from "next-intl";
import { numberOf } from "./episodes";
import type { Episode } from "./types";

const short = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);

/** Names of seasons and episodes. */
export function useEpisodeWords() {
  const t = useTranslations("tv");
  const tw = useTranslations("tvWall");
  const td = useTranslations("detail");
  return useMemo(() => {
    /** Files without a name are called after their number. */
    const named = (e: Pick<Episode, "title" | "episodeNumber">) => !!e.title && e.title.trim() !== t("episode", { number: e.episodeNumber }) && !/^(episode|第)\s*\d+\s*(集|话)?$/i.test(e.title.trim());
    return {
      season: (n: number) => (n === 0 ? t("specials") : t("season", { number: n })),
      title: (e: Episode) => (named(e) ? e.title! : t("episode", { number: numberOf(e) })),
      /** "S2 E5" */
      place: (e: Pick<Episode, "seasonNumber" | "episodeNumber">) => tw("place", { season: e.seasonNumber, episode: e.episodeNumber }),
      /** Name for "S2 E5 · Name"; null when it would only repeat the number. */
      name: (e: Pick<Episode, "title" | "episodeNumber">) => (named(e) ? e.title! : null),
      line: (e: Episode, max = 200) => (named(e) ? `${numberOf(e)}  ${short(e.title!, max)}` : t("episode", { number: numberOf(e) })),
      minutes: (n: number) => (n >= 60 ? td("hours", { h: Math.floor(n / 60), m: n % 60 }) : td("minutes", { m: n })),
      episodes: (n: number) => tw("episodes", { count: n }),
      left: (n: number) => tw("minutesLeft", { count: n }),
    };
  }, [t, tw, td]);
}
