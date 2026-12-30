"use client";

import { useEffect, useMemo, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useMusicPlayer } from "@/providers/music-player-provider";
import styles from "./player.module.css";

interface Line {
  /** Seconds; null when the text has no times. */
  at: number | null;
  text: string;
}
export interface Lyrics {
  lines: Line[];
  synced: boolean;
}

const STAMP = /\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?\]/g;
const TAG = /\[[a-zA-Z#][a-zA-Z0-9#]*:[^\]]*\]/g; // [ti:…], [ar:…], [offset:…]

/** LRC or plain text. A line can carry several times and then appears at each of them. */
export function parseLyrics(text: string): Lyrics {
  const lines: Line[] = [];
  let synced = false;
  for (const raw of text.split(/\r?\n/)) {
    const words = raw.replace(STAMP, "").replace(TAG, "").trim();
    const stamps = [...raw.matchAll(STAMP)];
    for (const [, m, s, f] of stamps) lines.push({ at: +m * 60 + +s + (f ? +f / 10 ** f.length : 0), text: words });
    if (stamps.length) synced = true;
    else if (words) lines.push({ at: null, text: words });
  }
  if (synced) lines.sort((a, b) => (a.at ?? Infinity) - (b.at ?? Infinity));
  return { lines, synced };
}

const lyricsQuery = (id: string | undefined) => ({
  queryKey: ["music-lyrics", id],
  queryFn: () => fetch(`/api/music/tracks/${id}/lyrics`).then((r) => r.json() as Promise<{ lyrics: string | null }>),
  staleTime: 3_600_000,
  enabled: !!id,
});

/** null = this track has none, undefined = not known yet. The following track's are fetched ahead. */
export function useLyrics(id: string | undefined, nextId: string | undefined): Lyrics | null | undefined {
  const { data, isError } = useQuery(lyricsQuery(id));
  useQuery(lyricsQuery(nextId));
  return useMemo(() => {
    if (!data) return isError ? null : undefined;
    const l = data.lyrics ? parseLyrics(data.lyrics) : null;
    return l?.lines.length ? l : null;
  }, [data, isError]);
}

/** After scrolling by hand the words stay put for this long. */
const HANDS_OFF_MS = 3000;

export function LyricsView({ lyrics }: { lyrics: Lyrics | null | undefined }) {
  const t = useTranslations("musicPlayer");
  const { currentTime, seek } = useMusicPlayer();
  const box = useRef<HTMLDivElement>(null);
  const hands = useRef(-Infinity);

  let active = -1;
  if (lyrics?.synced) for (const [i, l] of lyrics.lines.entries()) if (l.at !== null && l.at <= currentTime + 0.15) active = i;

  // Scrolls this box and nothing around it: scrollIntoView would move the page too.
  useEffect(() => {
    const el = box.current;
    if (!el || !lyrics?.synced) return;
    const centre = (smooth: boolean) => {
      const line = el.querySelector<HTMLElement>("[data-on]");
      const to = line ? line.offsetTop + line.offsetHeight / 2 - el.clientHeight / 2 : 0;
      el.scrollTo({ top: to, behavior: smooth && !matchMedia("(prefers-reduced-motion: reduce)").matches ? "smooth" : "auto" });
    };
    if (performance.now() - hands.current > HANDS_OFF_MS) centre(true);
    let first = true;
    const ro = new ResizeObserver(() => {
      if (first) first = false;
      else centre(false);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [active, lyrics]);

  if (lyrics === undefined) return null;
  if (!lyrics) return <p className={styles.noLyrics}>{t("noLyrics")}</p>;
  const touch = () => {
    hands.current = performance.now();
  };
  return (
    <div ref={box} data-scrolls className={styles.lyrics} data-synced={lyrics.synced || undefined} onWheel={touch} onTouchMove={touch}>
      {lyrics.lines.map((l, i) =>
        l.at === null ? (
          <p key={i}>{l.text}</p>
        ) : (
          <button
            key={i} type="button" tabIndex={-1} data-on={i === active || undefined}
            onClick={() => {
              hands.current = -Infinity;
              seek(l.at ?? 0);
            }}
          >
            {l.text || "\u00a0"}
          </button>
        ),
      )}
    </div>
  );
}
