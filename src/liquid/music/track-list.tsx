"use client";

import { memo, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type KeyboardEvent, type Ref } from "react";
import { useTranslations } from "next-intl";
import { Heart, MoreHorizontal, Music, Pause, Play } from "lucide-react";
import { useRootScale } from "@/hooks/use-root-scale";
import { resolveImageSrc } from "@/lib/image-utils";
import { glide } from "../scene";
import { useNow } from "./data";
import { length } from "./format";
import type { Track } from "./types";
import styles from "./music.module.css";

export interface TrackListHandle {
  /** Put the keyboard on the song that is on, or on the first one in view. */
  focus: () => void;
}

interface Props {
  ref?: Ref<TrackListHandle>;
  label: string;
  count: number;
  at: (index: number) => Track | null;
  /** Rows on screen have changed; fetch what is missing. */
  onRange?: (from: number, to: number) => void;
  /** Numbered, the artist only where it is not the album's, or with covers and the album's name. */
  look: "album" | "songs";
  albumArtist?: string;
  onPlay: (index: number) => void;
  onFavorite: (t: Track) => void;
  onMenu: (t: Track, x: number, y: number) => void;
}

/** Row height, rem. */
const ROW = { album: 3, songs: 3.6 };
const SPARE = 6;

/** Songs, as quiet rows on the page. Only the ones on screen exist; it scrolls with whatever scrolls around it. */
export function TrackList({ ref, label, count, at, onRange, look, albumArtist, onPlay, onFavorite, onMenu }: Props) {
  const now = useNow();
  const rowH = Math.round(ROW[look] * 16 * useRootScale());
  const list = useRef<HTMLUListElement>(null);
  const [span, setSpan] = useState({ from: 0, to: 24 });
  const [current, setCurrent] = useState(0);
  const wanted = useRef(-1);

  useLayoutEffect(() => {
    const el = list.current;
    const scroller = el?.closest<HTMLElement>("[data-list-scroll], [data-scene-scroll]");
    if (!el || !scroller) return;
    const look = () => {
      const top = -el.getBoundingClientRect().top;
      const from = Math.max(0, Math.floor(top / rowH) - SPARE);
      const to = Math.min(count, Math.ceil((top + innerHeight) / rowH) + SPARE);
      setSpan((s) => (s.from === from && s.to === to ? s : { from, to }));
    };
    look();
    scroller.addEventListener("scroll", look, { passive: true });
    addEventListener("resize", look);
    return () => {
      scroller.removeEventListener("scroll", look);
      removeEventListener("resize", look);
    };
  }, [rowH, count]);
  const from = Math.min(span.from, count);
  const to = Math.min(span.to, count);
  useEffect(() => onRange?.(from, to), [onRange, from, to]);

  // ── keyboard: one tab stop, up and down move it
  const go = useCallback(
    (i: number) => {
      const el = list.current;
      const page = el?.closest<HTMLElement>("[data-list-scroll], [data-scene-scroll]");
      if (!el || !page || i < 0 || i >= count) return;
      wanted.current = i;
      setCurrent(i);
      const y = el.getBoundingClientRect().top + i * rowH;
      const css = getComputedStyle(page);
      const high = parseFloat(css.scrollPaddingTop) || 0;
      const low = innerHeight - (parseFloat(css.scrollPaddingBottom) || 0);
      if (y < high) glide(page, page.scrollTop + y - high, 45);
      else if (y + rowH > low) glide(page, page.scrollTop + y + rowH - low, 45);
    },
    [count, rowH],
  );
  useEffect(() => {
    if (wanted.current < 0) return;
    const row = list.current?.querySelector<HTMLElement>(`[data-row="${wanted.current}"]`);
    if (!row) return; // comes with the scrolling
    wanted.current = -1;
    row.focus({ preventScroll: true });
  });
  useImperativeHandle(ref, () => ({
    focus: () => {
      const top = -(list.current?.getBoundingClientRect().top ?? 0);
      let i = -1;
      for (let k = from; k < to && i < 0; k++) if (now.id && at(k)?.id === now.id) i = k;
      go(i >= 0 ? i : Math.max(0, Math.ceil((top + 90) / rowH)));
    },
  }), [go, from, to, at, now.id, rowH]);
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const page = Math.max(1, Math.floor(innerHeight / rowH) - 5);
    const d = { ArrowDown: 1, ArrowUp: -1, PageDown: page, PageUp: -page, Home: -count, End: count }[e.key];
    if (d === undefined) return;
    e.preventDefault();
    e.stopPropagation();
    go(Math.min(Math.max(current + d, 0), count - 1));
  };

  const numbered = look === "album" && Array.from({ length: Math.min(count, 200) }, (_, i) => at(i)?.discNumber ?? 1).some((d) => d > 1);
  const stop = current >= from && current < to ? current : from;
  const rows = [];
  for (let i = from; i < to; i++) {
    const t = at(i);
    rows.push(
      <li key={t ? `${i}:${t.id}` : i} style={{ transform: `translateY(${i * rowH}px)`, height: rowH }}>
        {t ? (
          <Row
            track={t} index={i} look={look} tab={i === stop} on={now.id === t.id} playing={now.id === t.id && now.playing}
            number={numbered ? `${t.discNumber || 1}.${t.trackNumber ?? i + 1}` : String(t.trackNumber ?? i + 1)} artist={look === "songs" || t.artistName !== albumArtist ? t.artistName : undefined}
            onFocus={setCurrent} onPlay={onPlay} onFavorite={onFavorite} onMenu={onMenu}
          />
        ) : (
          <span className={styles.blank} data-look={look} />
        )}
      </li>,
    );
  }
  return (
    <ul ref={list} aria-label={label} className={styles.list} data-look={look} style={{ height: count * rowH }} onKeyDown={onKeyDown}>
      {rows}
    </ul>
  );
}

interface RowProps extends Pick<Props, "look" | "onPlay" | "onFavorite" | "onMenu"> {
  track: Track;
  index: number;
  tab: boolean;
  on: boolean;
  playing: boolean;
  number: string;
  artist?: string;
  onFocus: (i: number) => void;
}

const Row = memo(function Row({ track: t, index, look, tab, on, playing, number, artist, onFocus, onPlay, onFavorite, onMenu }: RowProps) {
  const w = useTranslations("musicPages");
  const p = useTranslations("musicPlayer");
  const tabIndex = tab ? 0 : -1;
  return (
    <div
      className={styles.row} data-on={on || undefined} data-look={look}
      onContextMenu={(e) => {
        e.preventDefault();
        onMenu(t, e.clientX, e.clientY);
      }}
    >
      <button
        type="button" data-row={index} tabIndex={tabIndex} className={styles.main} onFocus={() => onFocus(index)} onClick={() => onPlay(index)}
        aria-label={[t.title, t.artistName, on ? p("nowPlaying") : null].filter(Boolean).join(", ")} aria-current={on || undefined}
      >
        <span className={styles.lead}>
          {look === "songs" ? <Cover track={t} /> : <span className={styles.number}>{on ? null : number}</span>}
          {on && <Bars playing={playing} />}
          <i>{playing ? <Pause /> : <Play />}</i>
        </span>
        <span className={styles.name}>
          <b>{t.title}</b>
          {(artist || look === "songs") && <small>{artist}<em>{t.albumTitle && artist ? ` · ${t.albumTitle}` : t.albumTitle}</em></small>}
        </span>
        {look === "songs" && <span className={styles.album}>{t.albumTitle}</span>}
      </button>
      <button type="button" tabIndex={tabIndex} aria-pressed={!!t.isFavorite} className={`focus-ring ${styles.tool} ${styles.love}`} aria-label={p(t.isFavorite ? "unfavorite" : "favorite")} title={p(t.isFavorite ? "unfavorite" : "favorite")} onClick={() => onFavorite(t)}>
        <Heart />
      </button>
      <time>{length(t.durationSeconds)}</time>
      <button
        type="button" tabIndex={tabIndex} className={`focus-ring ${styles.tool}`} aria-label={w("more")} title={w("more")} aria-haspopup="menu"
        onClick={(e) => {
          const b = e.currentTarget.getBoundingClientRect();
          onMenu(t, b.left, b.bottom);
        }}
      >
        <MoreHorizontal />
      </button>
    </div>
  );
});

function Cover({ track: t }: { track: Track }) {
  return (
    <span className={styles.cover} style={t.coverBlur ? { backgroundImage: `url(${t.coverBlur})` } : undefined}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {t.coverPath ? <img src={resolveImageSrc(t.coverPath, 160)} alt="" loading="lazy" decoding="async" draggable={false} /> : <Music aria-hidden />}
    </span>
  );
}

const Bars = ({ playing }: { playing: boolean }) => (
  <span aria-hidden className={styles.bars} data-playing={playing || undefined}>
    <s /><s /><s />
  </span>
);
