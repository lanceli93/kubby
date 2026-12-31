"use client";

import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { ListMusic, Maximize2, X } from "lucide-react";
import { useMusicPlayer, type PlayerTrack } from "@/providers/music-player-provider";
import { Glass, GlassPopover } from "../../glass";
import { Disc, Key, Transport, Tube, Volume } from "./parts";
import { Queue } from "./queue";
import { openFull } from "./view";
import styles from "./player.module.css";

interface Props {
  track: PlayerTrack;
  /** The full view covers it. */
  away: boolean;
  /** Playing has been ended: on its way out. */
  gone: boolean;
}

/** The floating bar. `now-playing-bar` is what other files know it by (liquid.css, globals.css). */
export function Pill({ track, away, gone }: Props) {
  const t = useTranslations("musicPlayer");
  const { isPlaying, currentTime, duration, queue, index, next, playAlbum, stop } = useMusicPlayer();
  const slide = useRef<HTMLSpanElement>(null);
  const { hand, side } = useSwipe(slide, {
    left: () => next(),
    // `prev` starts the song again when it is under way; a swipe always means the one before
    right: () => (index > 0 ? playAlbum(queue, index - 1) : undefined),
    canRight: index > 0,
    up: openFull,
  });
  const of = duration || track.durationSeconds || 0;

  return (
    <section
      aria-label={t("player")} inert={away || gone} data-away={away || undefined} data-gone={gone || undefined}
      className={`np now-playing-bar ${styles.pill}`}
    >
      <Glass shape="pill" className={styles.glass} />
      <button
        type="button" aria-label={t("openTrack", { title: track.title })} className={`focus-ring ${styles.open}`} {...hand}
        style={{ "--done": of ? Math.min(1, currentTime / of) : 0 } as React.CSSProperties}
      >
        <span className={styles.ring} />
        <Disc track={track} turning={isPlaying} size={160} className={styles.small} />
        <span ref={slide} className={styles.slide}>
          <span key={`${index}-${track.id}`} data-from={side} className={styles.words}>
            <strong>{track.title}</strong>
            {track.artistName && <small>{track.artistName}</small>}
          </span>
        </span>
      </button>
      <Transport />
      <div className={styles.wide}>
        <Tube />
      </div>
      <div className={styles.tools}>
        <div className={styles.roomy}>
          <Volume />
          <GlassPopover
            side="top" align="end" sideOffset={18} label={t("queue")} className={`np-pop ${styles.queuePop}`}
            trigger={
              <Key label={t("queue")}>
                <ListMusic />
              </Key>
            }
          >
            <Queue />
          </GlassPopover>
        </div>
        <Key label={t("open")} className={styles.expand} onClick={openFull}>
          <Maximize2 />
        </Key>
        <Key label={t("close")} onClick={stop}>
          <X />
        </Key>
      </div>
    </section>
  );
}

const FAR = 52;

/** Finger on the pill: sideways changes the song, up or a tap opens the full view. */
function useSwipe(ref: React.RefObject<HTMLSpanElement | null>, { left, right, up, canRight }: { left: () => void; right: () => void; up: () => void; canRight: boolean }) {
  const from = useRef({ x: 0, y: 0, t: 0, on: false, moved: false });
  const [side, setSide] = useState<"left" | "right">();
  const put = (x: number, back = false) => {
    const el = ref.current;
    if (!el) return;
    el.style.transition = back ? "transform 0.2s cubic-bezier(.22,.9,.3,1), opacity 0.2s" : "none";
    el.style.transform = x ? `translateX(${x}px)` : "";
    el.style.opacity = x ? String(Math.max(0.15, 1 - Math.abs(x) / 160)) : "";
  };
  const hand = {
    onPointerDown: (e: React.PointerEvent) => {
      from.current = { x: e.clientX, y: e.clientY, t: e.timeStamp, on: e.pointerType !== "mouse", moved: false };
    },
    onPointerMove: (e: React.PointerEvent) => {
      const f = from.current;
      const dx = e.clientX - f.x;
      if (!f.on || (!f.moved && Math.hypot(dx, e.clientY - f.y) < 8)) return;
      f.moved = true;
      if (Math.abs(dx) > Math.abs(e.clientY - f.y)) put(dx > 0 && !canRight ? dx * 0.25 : dx);
    },
    onPointerUp: (e: React.PointerEvent) => {
      const f = from.current;
      if (!f.on || !f.moved) return;
      f.on = false;
      const dx = e.clientX - f.x;
      const dy = e.clientY - f.y;
      const fast = Math.abs(dx) / Math.max(1, e.timeStamp - f.t) > 0.45;
      if (dy < -28 && -dy > Math.abs(dx)) up();
      if (Math.abs(dx) < Math.abs(dy) || !(Math.abs(dx) > FAR || (fast && Math.abs(dx) > 20)) || (dx > 0 && !canRight)) return put(0, true);
      put(0);
      setSide(dx < 0 ? "right" : "left"); // the new title comes in from there
      if (dx < 0) left();
      else right();
    },
    onPointerCancel: () => {
      from.current.on = false;
      put(0, true);
    },
    onClick: (e: React.MouseEvent) => {
      if (!e.detail || !from.current.moved) up();
    },
  };
  return { hand, side };
}
