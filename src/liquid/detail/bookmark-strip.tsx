"use client";

import { useMemo } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Pencil, Trash2 } from "lucide-react";
import { useIsMobile } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";
import { resolveImageSrc } from "@/lib/image-utils";
import { Strip, type StripCell, type StripGrid } from "@/liquid/scene";
import { useSceneTile, useUnderSlab } from "@/liquid/stage/hooks";
import type { StageItem } from "@/liquid/stage/types";
import { clock } from "./format";
import type { BookmarkLook } from "./bookmark-look";
import type { Bookmark } from "./types";
import styles from "./detail.module.css";

interface Props<B extends Bookmark> {
  bookmarks: B[];
  /** The player at that moment. */
  href: (b: B) => string;
  look: (type: string | null | undefined) => BookmarkLook;
  /** Which disc or episode it is in, where there are several. */
  placeOf: ((b: B) => string) | null;
  flat: boolean;
  /** Scroll this one into view; `n` makes repeated requests distinct. */
  reveal?: { key: string; n: number } | null;
  onPlay: (b: B) => void;
  onEdit: (b: B) => void;
  onRemove: (b: B) => void;
  onPick?: (id: string | null) => void;
  onHover?: (id: string | null) => void;
  className?: string;
}

const GAP = 0.85;
const NOTES = 4; // rem under a landscape frame: time and two lines of note
const BESIDE = 6.4; // rem next to a portrait frame

const upright = (b: Bookmark) => (b.thumbnailAspect ?? 16 / 9) < 1;

/** Height of a frame for a landscape width. */
const high = (w: number) => (w * 9) / 16;
const tallWidth = (h: number) => (h * 2) / 3 + 0.6 + BESIDE;
const PHONE_H = 6.6;

/** Frames in order of time, landscape and portrait mixed: rows on desktop, one row to swipe on phones. */
export function BookmarkStrip<B extends Bookmark>(p: Props<B>) {
  const t = useTranslations("movies");
  const phone = useIsMobile();
  const { bookmarks } = p;
  const items = useMemo(() => bookmarks.map((b) => ({ key: b.id, width: upright(b) ? tallWidth(PHONE_H) : (PHONE_H * 16) / 9 })), [bookmarks]);
  const grid = useMemo<StripGrid | null>(
    () => (phone ? null : { cell: 17, gap: 1.1, rows: 3, height: (w) => high(w) + NOTES, width: (i, w) => (upright(bookmarks[i]) ? tallWidth(high(w)) : w) }),
    [phone, bookmarks],
  );
  return (
    <Strip
      items={items} label={t("bookmarks")} height={PHONE_H + NOTES} gap={GAP} grid={grid} reveal={p.reveal} className={p.className}
      render={(i, cell) => <Frame {...p} b={bookmarks[i]} cell={cell} h={cell.unit ? `${high(cell.unit)}px` : `${PHONE_H}rem`} />}
    />
  );
}

function Frame<B extends Bookmark>({ b, cell, h, href, look, placeOf, flat, onPlay, onEdit, onRemove, onPick, onHover }: Props<B> & { b: B; cell: StripCell; h: string }) {
  const t = useTranslations("detail");
  const tall = upright(b);
  const { icon, color, label } = look(b.iconType);
  const time = clock(b.timestampSeconds);
  const place = placeOf?.(b);
  const item = useMemo<StageItem>(
    () => ({
      key: `b:${b.id}`, id: b.id, kind: "movie", title: "", blur: null, rating: null, rows: [], wide: !tall,
      poster: tall ? (b.thumbnailPath ?? null) : null, still: tall ? null : (b.thumbnailPath ?? null), version: `b:${b.id}`,
    }),
    [b.id, b.thumbnailPath, tall],
  );
  const ref = useSceneTile<HTMLAnchorElement>(item, { clip: cell.clip, scale: tall ? 1.14 : 1.1 });
  const under = useUnderSlab<HTMLDivElement>();
  return (
    <div className={styles.frame} data-tall={tall || undefined} onPointerEnter={(e) => e.pointerType === "mouse" && onHover?.(b.id)} onPointerLeave={() => onHover?.(null)}>
      <Link
        ref={ref}
        href={href(b)}
        prefetch={false}
        draggable={false}
        className={styles.shot}
        style={{ height: h }}
        aria-label={[t("playFrom", { time }), place, label, b.note].filter(Boolean).join(", ")}
        data-tile={cell.focus["data-tile"]}
        tabIndex={cell.focus.tabIndex}
        onFocus={(e) => {
          cell.focus.onFocus();
          if (e.currentTarget.matches(":focus-visible")) onPick?.(b.id);
        }}
        onBlur={() => onPick?.(null)}
        onKeyDown={(e) => {
          if (e.key === "Delete") onRemove(b);
          else if (e.key === "e" || e.key === "E") onEdit(b);
          else return;
          e.preventDefault();
          e.stopPropagation();
        }}
        onClick={(e) => {
          if (e.ctrlKey || e.metaKey || e.shiftKey) return;
          e.preventDefault();
          onPlay(b);
        }}
      >
        {flat && b.thumbnailPath && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={resolveImageSrc(b.thumbnailPath, 640)} alt="" draggable={false} />
        )}
      </Link>
      <div ref={under} className={styles.words}>
        <div className={styles.when}>
          <i style={{ color }} title={label}>{icon}</i>
          <time>{time}</time>
          {place && <small>{place}</small>}
          <span className={styles.tools}>
            <button type="button" className="focus-ring" tabIndex={-1} title={t("edit")} aria-label={`${t("edit")} ${time}`} onClick={() => onEdit(b)}><Pencil /></button>
            <button type="button" className="focus-ring" tabIndex={-1} title={t("delete")} aria-label={`${t("delete")} ${time}`} onClick={() => onRemove(b)}><Trash2 /></button>
          </span>
        </div>
        <p className={cn(!b.note && styles.quiet)} title={b.note ?? undefined}>{b.note || b.tags?.map((x) => `#${x}`).join(" ") || label}</p>
      </div>
    </div>
  );
}
