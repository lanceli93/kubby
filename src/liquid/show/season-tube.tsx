"use client";

import { useCallback, useMemo, useState } from "react";
import { Check } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { resolveImageSrc } from "@/lib/image-utils";
import { MAX_BEADS } from "../stage/shaders/marks";
import type { TimelineMark } from "../stage/marks";
import { useUnderSlab } from "../stage/hooks";
import { clock } from "../detail/format";
import { TubeFrame, inset, useTube, useTubeSize } from "../detail/tube";
import { halfway, levelOf, minutesLeft, minutesOf, numberOf, seenIn, shareOf } from "./episodes";
import { useEpisodeWords } from "./words";
import type { Episode, Season } from "./types";
import tube from "../detail/detail.module.css";
import styles from "./show.module.css";

interface Props {
  host: HTMLElement | null;
  season: Season;
  next: Episode | null;
  flat: boolean;
  away: boolean;
  onPlay: (e: Episode) => void;
  onWatched: (e: Episode, on: boolean) => void;
}

interface Bead extends TimelineMark {
  episode: Episode;
}

/** Length of one episode along the tube; all are equally long. */
const UNIT = 100;
/** Room a bead with a number needs, design px. Closer together the tube would merge them into a count. */
const ROOM = 25;
const COLOR = { seen: "#7f8bf5", next: "#f0f1fa", open: "#5d6073" };

/** The season in the dock: one bead per episode, liquid as far as it has been watched. */
export function SeasonTube({ host, season, next, flat, away, onPlay, onWatched }: Props) {
  const t = useTranslations("show");
  const words = useEpisodeWords();
  const { episodes } = season;
  const n = episodes.length;
  const { tube: box, hold, size } = useTubeSize();
  const nextId = next?.id;

  const all = useMemo<Bead[]>(
    () => episodes.map((e, i) => ({
      id: e.id, t: (i + 0.5) * UNIT, episode: e, color: e.id === nextId ? COLOR.next : shareOf(e) > 0 ? COLOR.seen : COLOR.open,
      shot: e.stillPath ? { url: resolveImageSrc(e.stillPath, 640), aspect: 16 / 9 } : null,
    })),
    [episodes, nextId],
  );
  const inner = size.w - 28.8 * size.u - 10;
  const beaded = n <= MAX_BEADS && inner / n >= ROOM * size.u;
  // Without beads the position picks the episode. A finger cannot hover: the one it touches gets a bead, and with it the lens.
  const [held, setHeld] = useState<string | null>(null);
  const marks = useMemo(() => (beaded ? all : all.filter((b) => b.id === held)), [beaded, all, held]);
  const at = useCallback((x: number) => all[Math.min(Math.max(Math.floor(x / UNIT), 0), n - 1)], [all, n]);
  const format = useCallback((x: number) => words.line(at(x).episode, 44), [at, words]);
  const letGo = useCallback(() => setHeld(null), []);
  const level = levelOf(season, next);

  const { frame, active } = useTube<Bead>({
    tube: box, hold, u: size.u, duration: n * UNIT, position: level === null ? null : level * UNIT, marks, format, flat, away,
    onOpen: (b) => onPlay(b.episode),
    onPlace: (x) => onPlay(at(x).episode),
    onTouch: (x) => {
      const { id, episode } = at(x);
      if (held === id) onPlay(episode);
      setHeld(id);
      return id;
    },
    onTouchEnd: letGo,
  });
  // on phones the lens opens over these
  const under = useUnderSlab<HTMLDivElement>();
  const tag = useUnderSlab<HTMLSpanElement>();
  const count = useUnderSlab<HTMLSpanElement>();
  // numbers along the tube where there are no beads to carry them
  const step = [5, 10, 20, 50, 100].find((s) => (inner / n) * s >= 34 * size.u) ?? 200;
  const at0 = held ? episodes.findIndex((e) => e.id === held) : -1;
  const free = (i: number) => at0 < 0 || (Math.abs(i - at0) * inner) / n > 22 * size.u;
  const ruler = !beaded && size.w > 0 && (
    <div ref={under} className={styles.ruler} aria-hidden>
      {episodes.map((e, i) => (i === 0 || e.episodeNumber % step === 0) && free(i) && <span key={e.id} style={inset((i + 0.5) / n)}>{e.episodeNumber}</span>)}
    </div>
  );
  const e = active?.episode;

  return (
    <TubeFrame<Bead>
      {...frame} host={host} flat={flat} marks={marks} label={t("tube", { season: words.season(season.seasonNumber) })}
      start={<span ref={tag} className={tube.tag}>{words.season(season.seasonNumber)}</span>}
      end={<span ref={count} className={tube.end} title={t("watchedOf", { done: seenIn(season), count: n })}>{seenIn(season)}<small> / {n}</small></span>}
      over={ruler}
      icon={(b) => b.episode.episodeNumber}
      onLens={() => e && onPlay(e)}
      plain={
        <>
          {level !== null && <i className={tube.flatFill} style={inset(level / n)} />}
          {beaded && all.map((b) => (
            <button
              key={b.id} type="button" className={cn(tube.flatBead, styles.plain)} style={{ ...inset(b.t / (n * UNIT)), background: b.color, color: b.color === COLOR.next ? "#15151d" : undefined }} title={words.line(b.episode)}
              onClick={(ev) => {
                ev.stopPropagation();
                onPlay(b.episode);
              }}
            >
              {b.episode.episodeNumber}
            </button>
          ))}
        </>
      }
    >
      {e && (
        <>
          <button type="button" className={cn(tube.lensHead, "focus-ring")} onClick={() => onPlay(e)} aria-label={t("play", { name: words.line(e) })}>
            {words.name(e) && <b className={styles.number}>{numberOf(e)}</b>}
            <span className={styles.lensTitle}>{words.title(e)}</span>
            {minutesOf(e) > 0 && <time className={styles.length}>{words.minutes(minutesOf(e))}</time>}
          </button>
          {halfway(e) && <i className={styles.bar} style={{ "--done": shareOf(e) } as React.CSSProperties} />}
          <div className={tube.lensFoot}>
            <div className={styles.lensState}>
              {e.isPlayed ? <><Check aria-hidden />{t("watched")}</> : halfway(e) ? `${clock(e.playbackPositionSeconds)} · ${words.left(minutesLeft(e))}` : e.id === nextId ? t("upNext") : null}
            </div>
            <button type="button" className="focus-ring" onClick={() => onWatched(e, !e.isPlayed)}>{e.isPlayed ? t("notWatched") : t("seen")}</button>
          </div>
        </>
      )}
    </TubeFrame>
  );
}
