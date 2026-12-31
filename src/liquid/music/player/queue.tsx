"use client";

import { memo, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Music } from "lucide-react";
import { useRootScale } from "@/hooks/use-root-scale";
import { resolveImageSrc } from "@/lib/image-utils";
import { cn } from "@/lib/utils";
import { useMusicPlayer, type PlayerTrack } from "@/providers/music-player-provider";
import { clock } from "./parts";
import styles from "./player.module.css";

const ROW = 54; // px at scale 1
const SPARE = 6;

/** What plays next. Only the rows on screen exist: a queue can be a whole library. */
export function Queue({ className }: { className?: string }) {
  const { queue, index, isPlaying, playAlbum } = useMusicPlayer();
  return <List queue={queue} index={index} playing={isPlaying} play={playAlbum} className={className} />;
}

interface ListProps {
  queue: PlayerTrack[];
  index: number;
  playing: boolean;
  play: (queue: PlayerTrack[], i: number) => void;
  className?: string;
}

// apart from the clock of the player, which ticks four times a second
const List = memo(function List({ queue, index, playing, play, className }: ListProps) {
  const t = useTranslations("musicPlayer");
  const box = useRef<HTMLDivElement>(null);
  const row = ROW * useRootScale();
  const [view, setView] = useState({ top: 0, h: 0 });
  const was = useRef<number | null>(null);

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const read = () => setView({ top: el.scrollTop, h: el.clientHeight });
    const ro = new ResizeObserver(read);
    ro.observe(el);
    el.addEventListener("scroll", read, { passive: true });
    return () => {
      ro.disconnect();
      el.removeEventListener("scroll", read);
    };
  }, []);

  // Opens at the song that plays, and follows it as long as it was in sight.
  useEffect(() => {
    const el = box.current;
    const from = was.current;
    was.current = index;
    if (!el || from === index) return;
    const sees = (i: number) => (i + 1) * row > el.scrollTop && i * row < el.scrollTop + el.clientHeight;
    const to = index * row - (el.clientHeight - row) / 2;
    if (from === null) el.scrollTop = to;
    else if (sees(from) && !sees(index)) el.scrollTo({ top: to, behavior: "smooth" });
  }, [index, row]);

  const a = Math.max(0, Math.floor(view.top / row) - SPARE);
  const b = Math.min(queue.length, Math.ceil((view.top + view.h) / row) + SPARE);

  return (
    <div className={cn(styles.queue, className)} style={{ "--rows": queue.length } as React.CSSProperties}>
      <header>
        <strong>{t("queue")}</strong>
        <span>{t("songs", { count: queue.length })}</span>
      </header>
      <div ref={box} data-scrolls className={styles.rows}>
        <div role="list" style={{ height: queue.length * row }}>
          {queue.slice(a, b).map((track, k) => {
            const i = a + k;
            return (
              <div key={i} role="listitem" aria-setsize={queue.length} aria-posinset={i + 1} style={{ top: i * row, height: row }}>
                <button type="button" className="focus-ring" aria-current={i === index || undefined} onClick={() => play(queue, i)}>
                  <span className={styles.thumb} style={track.coverBlur ? { backgroundImage: `url(${track.coverBlur})` } : undefined}>
                    {track.coverPath ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={resolveImageSrc(track.coverPath, 96)} alt="" loading="lazy" draggable={false} />
                    ) : (
                      <Music aria-hidden />
                    )}
                    {i === index && (
                      <i data-playing={playing || undefined}>
                        <b />
                        <b />
                        <b />
                      </i>
                    )}
                  </span>
                  <span className={styles.words}>
                    <strong>{track.title}</strong>
                    {track.artistName && <small>{track.artistName}</small>}
                  </span>
                  <span className={styles.time}>{track.durationSeconds ? clock(track.durationSeconds) : ""}</span>
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
});
