"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { getBuiltinIcon, BUILTIN_BOOKMARK_ICONS } from "@/lib/bookmark-icons";
import { resolveImageSrc } from "@/lib/image-utils";
import { formatTime, type BookmarkData } from "./player-controls";

export interface PlayerIcon {
  id: string;
  label: string;
  imagePath: string;
  dotColor?: string;
}

interface Bead {
  left: number; // px
  items: BookmarkData[];
}

const CARD_LINGER_MS = 140;

function look(bm: BookmarkData, icons: PlayerIcon[]) {
  const builtin = getBuiltinIcon(bm.iconType || "bookmark");
  const custom = builtin ? undefined : icons.find((c) => c.id === bm.iconType);
  return { builtin, custom, color: builtin?.hexColor ?? custom?.dotColor ?? "#d5d6e6" };
}

function Glyph({ bm, icons, className }: { bm: BookmarkData; icons: PlayerIcon[]; className: string }) {
  const { builtin, custom } = look(bm, icons);
  if (custom)
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={resolveImageSrc(custom.imagePath)} alt="" className={`${className} object-contain`} />;
  const { icon: Icon, id } = builtin ?? BUILTIN_BOOKMARK_ICONS[0];
  return <Icon aria-hidden className={className} style={id === "star" || id === "heart" ? { fill: "currentColor" } : undefined} />;
}

/** Merge bookmarks whose beads would overlap. */
function toBeads(bookmarks: BookmarkData[], duration: number, width: number, bead: number): Bead[] {
  const out: Bead[] = [];
  for (const bm of [...bookmarks].sort((a, b) => a.timestampSeconds - b.timestampSeconds)) {
    const left = Math.min(width - bead * 0.6, Math.max(bead * 0.6, (bm.timestampSeconds / duration) * width));
    const last = out.at(-1);
    if (last && left - last.left < bead * 0.95) {
      last.items.push(bm);
      last.left += (left - last.left) / last.items.length;
    } else out.push({ left, items: [bm] });
  }
  return out;
}

interface LiquidTimelineProps {
  currentTime: number;
  duration: number;
  /** Bookmarks of the current disc; empty while locked. */
  bookmarks: BookmarkData[];
  icons: PlayerIcon[];
  /** User preference: colourless, dim beads. */
  subtle: boolean;
  onSeek: (seconds: number, rough?: boolean) => void;
  onPrepareSeek: (seconds: number) => void;
  onRestoreView?: (view: { lon: number; lat: number; fov: number }) => void;
  onDragChange: (dragging: boolean) => void;
  buffered: [number, number][];
  previewUrl: ((seconds: number) => string) | null;
}

/** The glass tube: played part is the liquid in it, bookmarks are beads. */
export function LiquidTimeline({ currentTime, duration, bookmarks, icons, subtle, onSeek, onPrepareSeek, onRestoreView, onDragChange, buffered, previewUrl }: LiquidTimelineProps) {
  const t = useTranslations("player");
  const tube = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, rem: 16 });
  const [drag, setDrag] = useState<number | null>(null); // 0..1
  const [hover, setHover] = useState<number | null>(null); // 0..1
  const [card, setCard] = useState<number | null>(null); // bead index
  const linger = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    const el = tube.current;
    if (!el) return;
    const ro = new ResizeObserver(() =>
      setSize({ width: el.clientWidth, rem: parseFloat(getComputedStyle(document.documentElement).fontSize) || 16 }),
    );
    ro.observe(el);
    return () => {
      ro.disconnect();
      clearTimeout(linger.current);
    };
  }, []);

  const beads = useMemo(
    () => (duration > 0 && size.width > 0 ? toBeads(bookmarks, duration, size.width, 1.35 * size.rem) : []),
    [bookmarks, duration, size],
  );

  const at = useCallback((clientX: number) => {
    const r = tube.current?.getBoundingClientRect();
    return r && r.width > 0 ? Math.min(1, Math.max(0, (clientX - r.left) / r.width)) : 0;
  }, []);

  const showCard = (i: number) => {
    clearTimeout(linger.current);
    setCard(i);
  };
  const hideCard = () => {
    clearTimeout(linger.current);
    linger.current = setTimeout(() => setCard(null), CARD_LINGER_MS);
  };
  const go = (bm: BookmarkData) => {
    setCard(null);
    onSeek(bm.timestampSeconds);
    if (bm.viewState) onRestoreView?.(bm.viewState);
  };
  const endDrag = (seek: boolean) => {
    if (drag === null) return;
    if (seek) onSeek(drag * duration, true);
    setDrag(null);
    onDragChange(false);
  };

  const played = drag ?? (duration > 0 ? Math.min(1, currentTime / duration) : 0);
  const open = card !== null ? beads[card] : undefined;
  const hint = drag ?? (open ? null : hover);
  const pointed = hint !== null && duration > 0 ? Math.floor(hint * duration) : null;
  useEffect(() => {
    if (pointed === null) return;
    const timer = setTimeout(() => onPrepareSeek(pointed), 60);
    return () => clearTimeout(timer);
  }, [pointed, onPrepareSeek]);
  const half = (open && open.items.length > 1 ? 8.25 : 7) * size.rem;
  const cardLeft = open ? Math.max(half, Math.min(size.width - half, open.left)) : 0;

  return (
    <div
      ref={tube}
      className="pl-tube"
      role="slider"
      tabIndex={-1}
      aria-label={t("timeline")}
      aria-valuemin={0}
      aria-valuemax={Math.round(duration)}
      aria-valuenow={Math.round(played * duration)}
      aria-valuetext={formatTime(played * duration)}
      data-dragging={drag !== null || undefined}
      onPointerDown={(e) => {
        if (e.button !== 0 || duration <= 0) return;
        e.preventDefault();
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // synthetic pointers have nothing to capture
        }
        setCard(null);
        setDrag(at(e.clientX));
        onDragChange(true);
      }}
      onPointerMove={(e) => {
        if (drag !== null) setDrag(at(e.clientX));
        else if (e.pointerType === "mouse") setHover(at(e.clientX));
      }}
      onPointerUp={() => endDrag(true)}
      onPointerCancel={() => endDrag(false)}
      onPointerLeave={() => setHover(null)}
    >
      <div className="pl-tube-glass">
        {duration > 0 && buffered.map(([from, to]) => <div key={from} className="pl-stored" style={{ left: `${(from / duration) * 100}%`, width: `${((to - from) / duration) * 100}%` }} />)}
        <div className="pl-fill" style={{ width: `${played * 100}%` }} />
      </div>
      <div className="pl-head" style={{ left: `${played * 100}%` }} />

      {beads.map((b, i) => {
        const many = b.items.length > 1;
        const first = b.items[0];
        const past = b.left <= played * size.width;
        return (
          <button
            key={first.id}
            type="button"
            tabIndex={-1}
            className="pl-bead"
            data-many={many || undefined}
            data-subtle={subtle || undefined}
            data-past={past || undefined}
            style={{ left: b.left, "--bead": subtle ? "#c9cad8" : look(first, icons).color } as React.CSSProperties}
            aria-label={many ? t("bookmarksHere", { count: b.items.length }) : `${formatTime(first.timestampSeconds)} ${first.note ?? ""}`.trim()}
            onPointerDown={(e) => e.stopPropagation()}
            onPointerEnter={(e) => e.pointerType === "mouse" && drag === null && showCard(i)}
            onPointerLeave={(e) => e.pointerType === "mouse" && hideCard()}
            onClick={() => (many ? setCard(card === i ? null : i) : go(first))}
          >
            {many ? b.items.length : <Glyph bm={first} icons={icons} className="h-[0.72rem] w-[0.72rem]" />}
          </button>
        );
      })}

      {hint !== null && duration > 0 && (
        <div
          className="pl-peek"
          data-dragging={drag !== null || undefined}
          style={{ left: previewUrl ? `clamp(6.4rem, ${hint * 100}%, calc(100% - 6.4rem))` : `clamp(2rem, ${hint * 100}%, calc(100% - 2rem))` }}
        >
          {previewUrl && <Preview url={previewUrl(hint * duration)} />}
          <span className="pl-time">{formatTime(hint * duration)}</span>
        </div>
      )}

      {open && drag === null && (
        <div
          className="pl-cards"
          data-many={open.items.length > 1 || undefined}
          style={{ left: cardLeft }}
          onPointerDown={(e) => e.stopPropagation()}
          onPointerMove={(e) => e.stopPropagation()}
          onPointerEnter={() => clearTimeout(linger.current)}
          onPointerLeave={(e) => e.pointerType === "mouse" && hideCard()}
        >
          {open.items.map((bm) => (
            <BookmarkCard key={bm.id} bm={bm} icons={icons} onClick={() => go(bm)} />
          ))}
        </div>
      )}
    </div>
  );
}

/** Keeps the last picture until the next one is there. */
function Preview({ url }: { url: string }) {
  const [shown, setShown] = useState<string | null>(null);
  useEffect(() => {
    const picture = new Image();
    let old = false;
    // a pointer on its way somewhere asks for nothing
    const timer = setTimeout(() => {
      picture.onload = () => !old && setShown(url);
      picture.src = url;
    }, 40);
    return () => {
      old = true;
      clearTimeout(timer);
    };
  }, [url]);
  if (!shown) return null;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={shown} alt="" draggable={false} className="pl-peek-picture" />;
}

function BookmarkCard({ bm, icons, onClick }: { bm: BookmarkData; icons: PlayerIcon[]; onClick: () => void }) {
  const tm = useTranslations("personalMetadata");
  const { builtin, custom, color } = look(bm, icons);
  const tags = bm.tags?.map((tag) => `#${tag}`).join(" ");
  return (
    <button type="button" tabIndex={-1} className="pl-card" onClick={onClick}>
      {bm.thumbnailPath && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={resolveImageSrc(bm.thumbnailPath, 480)} alt="" draggable={false} />
      )}
      <span className="pl-card-text">
        <span className="pl-card-head">
          <span className="flex min-w-0 items-center gap-1.5" style={{ color }}>
            <Glyph bm={bm} icons={icons} className="h-3.5 w-3.5 flex-none" />
            <span className="truncate">{custom?.label ?? tm(`builtinIcon_${(builtin ?? BUILTIN_BOOKMARK_ICONS[0]).id}`)}</span>
          </span>
          <span className="tabular-nums">{formatTime(bm.timestampSeconds)}</span>
        </span>
        {(bm.note || tags) && <span className="pl-card-note">{bm.note || tags}</span>}
      </span>
    </button>
  );
}
