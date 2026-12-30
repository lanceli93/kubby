"use client";

import { useMemo } from "react";
import { useUserPreferences } from "@/hooks/use-user-preferences";
import type { PlateRun } from "@/liquid/stage/plate";
import type { StageItem } from "@/liquid/stage/types";
import { CINEMA, TV } from "@/liquid/wall/domain";
import { toItem, type PersonKind, type WallMovie } from "@/liquid/wall/items";
import { useItemText } from "@/liquid/wall/use-item-text";
import type { CastMember } from "./types";

const line = (text: string): PlateRun => ({ text, size: 13.2, weight: 480, ink: 0.76, glow: 0.06, gap: 13 });

/** Posters and portraits for the strips, with the same words and light as on the wall. */
export function useStageItems() {
  const text = useItemText(CINEMA);
  const tv = useItemText(TV);
  const { data: prefs } = useUserPreferences();
  return useMemo(() => {
    const credited = (kind: PersonKind) => (c: CastMember): StageItem => {
      const base = toItem({ kind, section: "grid", person: { ...c, type: "actor", isFavorite: !!c.isFavorite, movieCount: 0 } }, text, prefs);
      const extra = [c.role, c.ageAtRelease != null ? text.age(c.ageAtRelease) : null].filter((s): s is string => !!s);
      return {
        ...base,
        // the last row on the wall counts films; here it says who they play
        rows: [...base.rows.slice(0, -1), ...extra.map((s) => [line(s)])],
        label: undefined, // the caption below carries the name
        version: `${base.version}|${extra.join("|")}`,
      };
    };
    return {
      film: (movie: WallMovie): StageItem => toItem({ kind: "movie", section: "grid", movie }, text, prefs),
      show: (movie: WallMovie): StageItem => toItem({ kind: "show", section: "grid", movie }, tv, prefs),
      person: credited("person"),
      tvPerson: credited("tvPerson"),
    };
  }, [text, tv, prefs]);
}
