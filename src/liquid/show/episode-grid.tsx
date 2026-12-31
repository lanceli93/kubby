"use client";

import { useMemo, type MouseEvent } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { Check, Ellipsis, Star } from "lucide-react";
import { useIsMobile } from "@/hooks/use-mobile";
import { resolveImageSrc } from "@/lib/image-utils";
import { cn } from "@/lib/utils";
import { longDate } from "../detail/format";
import { Strip, type StripCell, type StripGrid } from "../scene";
import { useSceneTile, useUnderSlab } from "../stage/hooks";
import type { StageItem } from "../stage/types";
import { halfway, minutesLeft, minutesOf, numberOf, shareOf } from "./episodes";
import { episodePage } from "./use-episode-play";
import { useEpisodeWords } from "./words";
import type { EpisodeRequest } from "./episode-menu";
import type { Episode, Season } from "./types";
import detail from "../detail/detail.module.css";
import styles from "./show.module.css";

interface Props {
  season: Season;
  next: Episode | null;
  flat: boolean;
  onPlay: (e: Episode) => void;
  onWatched: (e: Episode, on: boolean) => void;
  onRate: (e: Episode) => void;
  onMenu: (r: EpisodeRequest) => void;
}

/** A season of this many episodes is shown whole. */
const WHOLE = { wide: 16, phone: 10 };
const FOLDED = { wide: 3, phone: 6 };

/** Stills with everything about each episode under them; on phones a list. */
export function EpisodeGrid(p: Props) {
  const t = useTranslations("show");
  const phone = useIsMobile();
  const { episodes } = p.season;
  const items = useMemo(() => episodes.map((e) => ({ key: e.id, width: 0 })), [episodes]);
  const about = episodes.some((e) => e.overview);
  // folded, a long season shows the rows where one is, not its beginning
  const from = Math.max(episodes.findIndex((e) => e.id === p.next?.id), 0);
  const grid = useMemo<StripGrid>(() => {
    const device = phone ? "phone" : "wide";
    const fold = episodes.length > WHOLE[device] ? { rows: FOLDED[device], from, above: (count: number) => t("earlier", { count }) } : {};
    return phone ? { columns: 1, gap: 0.9, height: () => 5.5, ...fold } : { cell: 17.5, gap: 1.2, height: (w) => (w * 9) / 16 + (about ? 5.5 : 2.9), ...fold };
  }, [phone, about, episodes.length, from, t]);
  if (!episodes.length) return <p className={styles.none}>{t("empty")}</p>;
  return <Strip key={p.season.id} items={items} label={t("episodes")} height={0} grid={grid} render={(i, cell) => <Tile {...p} e={episodes[i]} cell={cell} row={phone} about={about} />} />;
}

function Tile({ e, cell, row, about, next, flat, onPlay, onWatched, onRate, onMenu }: Props & { e: Episode; cell: StripCell; row: boolean; about: boolean }) {
  const t = useTranslations("show");
  const tw = useTranslations("wall");
  const tm = useTranslations("movies");
  const ts = useTranslations("scene");
  const words = useEpisodeWords();
  const locale = useLocale();
  const share = halfway(e) ? shareOf(e) : 0;
  const number = numberOf(e);
  const title = words.title(e);
  const item = useMemo<StageItem>(
    () => ({
      key: `e:${e.id}`, id: e.id, kind: "show", title: "", poster: null, blur: null, still: e.stillPath ?? null, rating: null, rows: [], wide: true,
      progress: share || undefined, version: `e:${e.id}|${share}`,
    }),
    [e.id, e.stillPath, share],
  );
  const ref = useSceneTile<HTMLAnchorElement>(item, { clip: cell.clip, scale: 1.1 });
  const under = useUnderSlab<HTMLDivElement>();
  const digits = useUnderSlab<HTMLElement>();
  const minutes = minutesOf(e);
  const aired = longDate(e.airDate, locale, "short");
  const rated = !!e.personalRating && e.personalRating > 0;
  const menuAt = (el: Element) => {
    const r = el.getBoundingClientRect();
    onMenu({ episode: e, x: r.left, y: r.bottom });
  };
  return (
    <div
      className={styles.episode} data-row={row || undefined} data-seen={e.isPlayed || undefined}
      onContextMenu={(ev: MouseEvent) => {
        ev.preventDefault();
        if (ev.clientX || ev.clientY) onMenu({ episode: e, x: ev.clientX, y: ev.clientY });
        else menuAt(ev.target as Element); // from the keyboard
      }}
    >
      <Link
        ref={ref} href={episodePage(e.id)} prefetch={false} draggable={false} className={cn(detail.shot, styles.still)} {...cell.focus}
        aria-label={[t("play", { name: words.line(e) }), e.isPlayed ? t("watched") : share ? words.left(minutesLeft(e)) : null].filter(Boolean).join(", ")}
        onKeyDown={(ev) => {
          if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
          if (ev.key === "w" || ev.key === "W") onWatched(e, !e.isPlayed);
          else if (ev.key === "r" || ev.key === "R") onRate(e);
          else return;
          ev.preventDefault();
          ev.stopPropagation();
        }}
        onClick={(ev) => {
          if (ev.ctrlKey || ev.metaKey || ev.shiftKey) return;
          ev.preventDefault();
          onPlay(e);
        }}
      >
        {!e.stillPath && <b ref={digits} className={styles.digits} aria-hidden>{number}</b>}
        {flat && e.stillPath && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={resolveImageSrc(e.stillPath, 640)} alt="" draggable={false} />
        )}
        {flat && share > 0 && <i className={styles.bar} style={{ "--done": share } as React.CSSProperties} />}
      </Link>
      <div ref={under} className={styles.words}>
        <div className={styles.name}>
          {words.name(e) && <b>{number}</b>}
          <span className={styles.title} title={title}>{title}</span>
          <span className={styles.tools}>
            <button
              type="button" className="focus-ring" tabIndex={-1} data-on={rated || undefined} title={rated ? ts("editRating", { value: e.personalRating!.toFixed(1) }) : `${tm("setRating")} (R)`}
              aria-label={`${rated ? ts("editRating", { value: e.personalRating!.toFixed(1) }) : tm("setRating")} ${number}`} onClick={() => onRate(e)}
            >
              <Star className={rated ? "fill-current" : ""} />
              {rated && e.personalRating!.toFixed(1)}
            </button>
            <button
              type="button" className="focus-ring" tabIndex={-1} data-on={e.isPlayed || undefined} aria-pressed={e.isPlayed}
              title={`${e.isPlayed ? tw("markUnwatched") : tw("markWatched")} (W)`} aria-label={`${t("watched")} ${number}`} onClick={() => onWatched(e, !e.isPlayed)}
            >
              <Check strokeWidth={2.6} />
            </button>
            <button type="button" className="focus-ring" tabIndex={-1} title={ts("moreActions")} aria-label={`${ts("moreActions")} ${number}`} aria-haspopup="menu" onClick={(ev) => menuAt(ev.currentTarget)}>
              <Ellipsis />
            </button>
          </span>
        </div>
        <p className={styles.meta}>
          {e.id === next?.id && !e.isPlayed && <em>{t("upNext")}</em>}
          {minutes > 0 && <span>{share ? words.left(minutesLeft(e)) : words.minutes(minutes)}</span>}
          {aired && !(row && e.id === next?.id) && <span>{aired}</span>}
        </p>
        {about && !row && e.overview && <p className={styles.about} title={e.overview}>{e.overview}</p>}
      </div>
    </div>
  );
}
