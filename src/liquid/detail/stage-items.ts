"use client";

import { useMemo } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useUserPreferences } from "@/hooks/use-user-preferences";
import type { PlateRun } from "@/liquid/stage/plate";
import type { StageItem } from "@/liquid/stage/types";
import { toItem, type ItemText, type WallMovie } from "@/liquid/wall/items";
import type { CastMember } from "./types";

const line = (text: string): PlateRun => ({ text, size: 13.2, weight: 480, ink: 0.76, glow: 0.06, gap: 13 });

/** Posters and portraits for the strips, with the same words and light as on the wall. */
export function useStageItems() {
  const locale = useLocale();
  const t = useTranslations("wall");
  const { data: prefs } = useUserPreferences();
  return useMemo(() => {
    const text: ItemText = {
      locale, mine: t("mine"),
      minutes: (n) => t("minutes", { count: n }), left: (n) => t("minutesLeft", { count: n }),
      films: (n) => t("films", { count: n }), age: (n) => t("atAge", { age: n }),
    };
    return {
      film: (movie: WallMovie): StageItem => toItem({ kind: "movie", section: "grid", movie }, text, prefs),
      person: (c: CastMember): StageItem => {
        const base = toItem({ kind: "person", section: "grid", person: { ...c, type: "actor", isFavorite: !!c.isFavorite, movieCount: 0 } }, text, prefs);
        const extra = [c.role, c.ageAtRelease != null ? text.age(c.ageAtRelease) : null].filter((s): s is string => !!s);
        return {
          ...base,
          // the last row on the wall counts films; here it says who they play
          rows: [...base.rows.slice(0, -1), ...extra.map((s) => [line(s)])],
          label: undefined, // the caption below carries the name
          version: `${base.version}|${extra.join("|")}`,
        };
      },
    };
  }, [locale, t, prefs]);
}
