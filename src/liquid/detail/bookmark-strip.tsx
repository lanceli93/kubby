"use client";

import { useEffect, useMemo, useRef } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Pencil, Trash2 } from "lucide-react";
import { useIsMobile } from "@/hooks/use-mobile";
import { useRootScale } from "@/hooks/use-root-scale";
import { cn } from "@/lib/utils";
import { resolveImageSrc } from "@/lib/image-utils";
import { Strip, useStripHeight, type StripCell } from "@/liquid/scene";
import { useSceneTile, useUnderSlab } from "@/liquid/stage/hooks";
import type { StageItem } from "@/liquid/stage/types";
import { clock } from "./format";
import type { BookmarkLook } from "./bookmark-look";
import { bookmarkAt, playHref } from "./use-play";
import type { Bookmark } from "./types";
import styles from "./detail.module.css";

interface Props {
  movieId: string;
  bookmarks: Bookmark[];
  look: (type: string | null | undefined) => BookmarkLook;
  discName: ((n: number) => string) | null;
  flat: boolean;
  /** Scroll this one into view; `n` makes repeated requests distinct. */
  reveal: { id: string; n: number } | null;
  onPlay: (b: Bookmark) => void;
  onEdit: (b: Bookmark) => void;
  onRemove: (b: Bookmark) => void;
  onPick: (id: string | null) => void;
  onHover: (id: string | null) => void;
  className?: string;
}

const GAP = 0.85;
const NOTES = 4; // rem under a landscape frame: time and two lines of note
const BESIDE = 6.4; // rem next to a portrait frame

const upright = (b: Bookmark) => (b.thumbnailAspect ?? 16 / 9) < 1;

/** Frames in order of time, landscape and portrait mixed. */
export function BookmarkStrip(p: Props) {
  const t = useTranslations("movies");
  const phone = useIsMobile();
  const band = useStripHeight();
  const rem = useRootScale() * 16;
  const h = phone ? 6.6 : Math.max(4.4, band - 2.9);
  const { bookmarks } = p;
  const items = useMemo(() => bookmarks.map((b) => ({ key: b.id, width: upright(b) ? (h * 2) / 3 + 0.6 + BESIDE : (h * 16) / 9 })), [bookmarks, h]);

  const root = useRef<HTMLDivElement>(null);
  const { reveal } = p;
  useEffect(() => {
    if (!reveal) return;
    const i = items.findIndex((x) => x.key === reveal.id);
    const el = root.current?.querySelector<HTMLElement>("[role=list]");
    if (i < 0 || !el) return;
    const x = items.slice(0, i).reduce((a, w) => a + w.width + GAP, 0) * rem;
    el.scrollTo({ left: Math.max(0, x - 2 * rem), behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    // only when asked
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reveal]);

  return (
    <div ref={root} className="contents">
      <Strip items={items} label={t("bookmarks")} height={h + NOTES} gap={GAP} className={p.className} render={(i, cell) => <Frame {...p} b={bookmarks[i]} cell={cell} h={h} />} />
    </div>
  );
}

function Frame({ b, cell, h, movieId, look, discName, flat, onPlay, onEdit, onRemove, onPick, onHover }: Props & { b: Bookmark; cell: StripCell; h: number }) {
  const t = useTranslations("detail");
  const tall = upright(b);
  const { icon, color, label } = look(b.iconType);
  const time = clock(b.timestampSeconds);
  const disc = discName?.(b.discNumber ?? 1);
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
    <div className={styles.frame} data-tall={tall || undefined} onPointerEnter={(e) => e.pointerType === "mouse" && onHover(b.id)} onPointerLeave={() => onHover(null)}>
      <Link
        ref={ref}
        href={playHref(movieId, bookmarkAt(b))}
        prefetch={false}
        draggable={false}
        className={styles.shot}
        style={{ height: `${h}rem` }}
        aria-label={[t("playFrom", { time }), disc, label, b.note].filter(Boolean).join(", ")}
        data-tile={cell.focus["data-tile"]}
        tabIndex={cell.focus.tabIndex}
        onFocus={(e) => {
          cell.focus.onFocus();
          if (e.currentTarget.matches(":focus-visible")) onPick(b.id);
        }}
        onBlur={() => onPick(null)}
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
          {disc && <small>{disc}</small>}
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
