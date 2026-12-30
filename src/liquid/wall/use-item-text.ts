"use client";

import { useMemo } from "react";
import { useLocale } from "next-intl";
import { useWallWords, type WallDomain } from "./domain";
import type { ItemText } from "./items";

/** The words `toItem` puts on slabs and cards. Name the domain on pages without a wall around them. */
export function useItemText(domain?: WallDomain): ItemText {
  const locale = useLocale();
  const t = useWallWords(domain);
  return useMemo(
    () => ({
      locale,
      mine: t("mine"),
      minutes: (n) => t("minutes", { count: n }),
      left: (n) => t("minutesLeft", { count: n }),
      films: (n) => t("films", { count: n }),
      age: (n) => t("atAge", { age: n }),
      seasons: (n) => t("seasons", { count: n }),
      episodes: (n) => t("episodes", { count: n }),
      place: (season, episode) => t("place", { season, episode }),
      songs: (n) => t("songs", { count: n }),
    }),
    [locale, t],
  );
}
