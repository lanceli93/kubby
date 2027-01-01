"use client";

import { Ellipsis, Pause, Play, Shuffle } from "lucide-react";
import { useTranslations } from "next-intl";
import { musicPlayer } from "@/providers/music-player-provider";
import { GlassButton } from "../glass";
import { useScrolledAway } from "../detail/play-cluster";
import styles from "./music.module.css";

/** Play all (or go on, or pause, when it is on already), shuffle, and the menu. */
export function Actions({ on, playing, disabled, onPlay, onMenu, children }: {
  /** Something from here is loaded in the player. */
  on: boolean;
  playing: boolean;
  disabled?: boolean;
  onPlay: (shuffled: boolean) => void;
  /** Null where there would be nothing in it. */
  onMenu: ((x: number, y: number) => void) | null;
  children?: React.ReactNode;
}) {
  const t = useTranslations("music");
  const w = useTranslations("musicPages");
  const p = useTranslations("musicPlayer");
  const [ref, away] = useScrolledAway<HTMLDivElement>(76); // glass is not cut off by the edge the words dissolve at
  const label = on ? p(playing ? "pause" : "play") : t("playAll");
  return (
    <div ref={ref} className={styles.actions} data-glass-hidden={away || undefined}>
      <GlassButton
        layer="stage" size="lg" label={label} disabled={disabled} className={styles.start} onClick={() => (on ? musicPlayer.toggle() : onPlay(false))}
        icon={playing ? <Pause className="fill-white" /> : <Play className="fill-white" />}
      >
        {label}
      </GlassButton>
      <GlassButton layer="stage" icon={<Shuffle />} label={t("shuffle")} disabled={disabled} onClick={() => onPlay(true)} />
      {onMenu && (
        <GlassButton
          layer="stage" icon={<Ellipsis />} label={w("more")} aria-haspopup="menu"
          onClick={(e) => {
            const b = e.currentTarget.getBoundingClientRect();
            onMenu(b.left, b.bottom + 4);
          }}
        />
      )}
      {children}
    </div>
  );
}
