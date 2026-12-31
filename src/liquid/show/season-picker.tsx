"use client";

import { useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { useTranslations } from "next-intl";
import { useIsMobile } from "@/hooks/use-mobile";
import { GlassPopover, GlassSegmented } from "../glass";
import { useStageSnapshot } from "../stage/liquid-stage";
import { seenIn, shareOf } from "./episodes";
import { useEpisodeWords } from "./words";
import type { Season } from "./types";
import styles from "./show.module.css";

interface Props {
  seasons: Season[];
  value: number;
  onPick: (season: number) => void;
}

/** Seasons side by side while they fit, else a list that also says how far each one has been watched. */
export function SeasonPicker({ seasons, value, onPick }: Props) {
  const t = useTranslations("show");
  const words = useEpisodeWords();
  const phone = useIsMobile();
  const [open, setOpen] = useState(false);
  const { view } = useStageSnapshot();
  if (seasons.length < 2) return null;
  if (seasons.length <= (phone ? 3 : 5))
    return (
      <GlassSegmented
        variant="quiet" size="sm" label={t("season")} value={String(value)} onChange={(v) => onPick(Number(v))} className={styles.seasons}
        items={seasons.map((s) => ({ value: String(s.seasonNumber), label: words.season(s.seasonNumber) }))}
      />
    );
  return (
    <GlassPopover
      open={open && view !== "wall"} onOpenChange={setOpen} align="start" label={t("season")} className={styles.panel}
      trigger={
        <button type="button" className={`${styles.pick} focus-ring`}>
          {words.season(value)}
          <ChevronDown aria-hidden data-open={open || undefined} />
        </button>
      }
    >
      <ul>
        {seasons.map((s) => {
          const seen = seenIn(s);
          const n = s.episodes.length;
          const done = n ? s.episodes.reduce((a, e) => a + shareOf(e), 0) / n : 0;
          return (
            <li key={s.id}>
              <button
                type="button" className="focus-ring" aria-current={s.seasonNumber === value || undefined}
                ref={(el) => {
                  if (s.seasonNumber === value) el?.scrollIntoView({ block: "center" });
                }}
                onClick={() => {
                  setOpen(false);
                  onPick(s.seasonNumber);
                }}
              >
                <b>{words.season(s.seasonNumber)}</b>
                <small>{seen === n && n > 0 ? <Check aria-label={t("watched")} /> : done > 0 ? `${seen} / ${n}` : words.episodes(n)}</small>
                <i style={{ "--done": done } as React.CSSProperties} data-quiet={!done || done === 1 || undefined} />
              </button>
            </li>
          );
        })}
      </ul>
    </GlassPopover>
  );
}
