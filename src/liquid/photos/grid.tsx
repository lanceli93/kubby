"use client";

import { memo, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type Ref } from "react";
import { useTranslations } from "next-intl";
import { Check, ImageOff, Play } from "lucide-react";
import { useRootScale } from "@/hooks/use-root-scale";
import { cn } from "@/lib/utils";
import { arrive, leavePlaces, printIn, rectOf, type Print } from "./flight";
import { duration, useFormat } from "./format";
import { covered, layoutTimeline, monthAt, neighbourRow, rowAt, rowOf, type Geometry } from "./layout";
import { MonthRail } from "./rail";
import { usePhotos, type Timeline } from "./timeline";
import type { Selection } from "./use-selection";
import { thumbOf, type PhotoItem, type Rect, type Scope } from "./types";
import styles from "./photos.module.css";

/** Sizes in design px (16 px root). */
const GAP = 4, HEADING = 60, ROW = 204, ROW_PHONE = 118;

const useIsoLayoutEffect = typeof window === "undefined" ? () => undefined : useLayoutEffect;

/** Where each timeline was left, for coming back to it. */
const places = new Map<string, number>();

export interface GridHandle {
  /** Where photo `i` stands on screen; null when it is not there. */
  print: (i: number, ratio: number) => Print | null;
  /** Brings it into view if it is not completely visible. */
  reveal: (i: number) => void;
  focus: (i: number) => void;
}

interface Props {
  scope: Scope;
  tl: Timeline;
  selection: Selection;
  onOpen: (i: number, item: PhotoItem) => void;
  /** In the viewer now: its place stays empty. */
  away: number | null;
  /** Nothing lies over the grid: it takes the keys. */
  active: boolean;
  /** Scrolls with the photos, above them. */
  head?: ReactNode;
  className?: string;
  ref?: Ref<GridHandle>;
}

export function PhotoGrid({ scope, tl, selection, onOpen, away, active, head, className, ref }: Props) {
  const t = useTranslations("photos");
  const f = useFormat();
  const u = useRootScale();
  const scroller = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ w: number; h: number; top: number; phone: boolean } | null>(null);
  const place = `${scope.albumId}|${scope.libraryId}`;

  useIsoLayoutEffect(() => {
    const measure = () => {
      const s = scroller.current;
      const c = canvas.current;
      if (!s || !c?.clientWidth) return;
      const next = { w: c.clientWidth, h: s.clientHeight, top: c.offsetTop, phone: innerWidth < 640 };
      setSize((o) => (o && o.w === next.w && o.h === next.h && o.top === next.top && o.phone === next.phone ? o : next));
    };
    measure();
    const ro = new ResizeObserver(measure);
    if (scroller.current) ro.observe(scroller.current);
    if (canvas.current) ro.observe(canvas.current);
    return () => ro.disconnect();
  }, []);

  const w = size?.w ?? 0;
  const phone = !!size?.phone;
  const geo = useMemo(
    () => (w ? layoutTimeline(tl, { width: w, target: (phone ? ROW_PHONE : ROW) * u, gap: Math.round((phone ? GAP * 0.5 : GAP) * u), heading: Math.round(HEADING * u) }) : null),
    [tl, w, phone, u],
  );

  // ── Scrolling ──
  // Only the half screen we are in is state; everything between renders nothing.
  const [half, setHalf] = useState(0);
  const [flying, setFlying] = useState(false);
  const pos = useRef({ y: 0, timer: 0 });
  const onScroll = useCallback(() => {
    const el = scroller.current;
    if (!el) return;
    const y = el.scrollTop;
    const p = pos.current;
    // Thrown or dragged along: load nothing until it is clear where this ends.
    if (Math.abs(y - p.y) > el.clientHeight * 1.2) {
      setFlying(true);
      clearTimeout(p.timer);
      p.timer = window.setTimeout(() => setFlying(false), 110);
    }
    p.y = y;
    places.set(place, y);
    setHalf(Math.floor(y / (el.clientHeight / 2)));
  }, [place]);
  useEffect(() => {
    const p = pos.current;
    return () => clearTimeout(p.timer);
  }, []);

  const jump = useCallback((y: number) => {
    if (scroller.current) scroller.current.scrollTop = y;
    onScroll();
  }, [onScroll]);

  // The same photo stays under the header when the width or the photos change;
  // on arrival it is the place where this timeline was left.
  const before = useRef<{ geo: Geometry; top: number } | null>(null);
  const top = size?.top ?? 0;
  useIsoLayoutEffect(() => {
    if (!geo) return;
    const was = before.current;
    before.current = { geo, top };
    if (!was) {
      const y = places.get(place);
      if (y) jump(y);
      return;
    }
    const y = pos.current.y;
    const el = scroller.current;
    if (!el || y < 2 || was.geo === geo || !was.geo.rows.length || !geo.rows.length) return;
    const row = was.geo.rows[rowAt(was.geo, y - was.top + covered(el))];
    const m = was.geo.months[monthAt(was.geo, row.y)];
    const same = geo.months.find((x) => x.key <= m.key) ?? geo.months[geo.months.length - 1];
    const i = same.key === m.key ? Math.min(same.from + row.from - m.from, same.from + same.count - 1) : same.from;
    jump(geo.rows[rowOf(geo, i)].y + top - (row.y + was.top - y));
  }, [geo, top, place, jump]);

  const screen = size?.h ?? 0;
  const a = geo?.rows.length ? rowAt(geo, half * (screen / 2) - screen * 0.7 - top) : 0;
  const z = geo?.rows.length ? rowAt(geo, half * (screen / 2) + screen * 2.2 - top) + 1 : 0;
  const rows = geo?.rows.slice(a, z) ?? [];
  const first = rows[0]?.from ?? 0;
  const end = rows[rows.length - 1]?.to ?? 0;
  const photo = usePhotos(scope, tl, first, end, !flying);

  // ── Focus and keys ──
  const [cursor, setCursor] = useState<number | null>(null);
  const [asked, setAsked] = useState(0); // counts moves by key: each one wants the focus
  const cell = (i: number) => canvas.current?.querySelector<HTMLElement>(`[data-i="${i}"]`) ?? null;

  const reveal = useCallback((i: number, near = false) => {
    const el = scroller.current;
    if (!geo || !el || i >= tl.total) return;
    const r = geo.rows[rowOf(geo, i)];
    const y = r.y + top;
    const over = covered(el);
    if (near) {
      if (y - over < el.scrollTop) jump(y - over);
      else if (y + r.h + 24 > el.scrollTop + el.clientHeight) jump(y + r.h + 24 - el.clientHeight);
    } else if (y < el.scrollTop + over || y + r.h > el.scrollTop + el.clientHeight) jump(y - (el.clientHeight - r.h) / 2);
  }, [geo, top, tl.total, jump]);

  useImperativeHandle(ref, () => ({
    print: (i, ratio) => {
      const box = cell(i);
      const s = scroller.current;
      if (!box || !s) return null;
      const seen = rectOf(box);
      if (seen.y + seen.h < 4 || seen.y > s.clientHeight - 4) return null;
      // The picture may be a little larger than its place: the pointer is on it.
      return printIn(rectOf(box.querySelector("img") ?? box), seen, ratio, parseFloat(getComputedStyle(box).borderTopLeftRadius) || 0);
    },
    reveal,
    focus: (i) => {
      setCursor(i);
      cell(i)?.focus({ preventScroll: true });
    },
  }), [reveal]);

  useEffect(() => {
    if (asked && cursor !== null) cell(cursor)?.focus({ preventScroll: true });
  }, [asked, cursor]);

  useEffect(() => {
    if (!active || !geo?.rows.length) return;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || el.closest?.("input, textarea, select, [role=slider], [role=menu], [role=dialog]") || document.querySelector("[role=dialog][data-state=open], .lq-menu[data-open=true]")) return;
      const s = scroller.current;
      if (!s) return;
      if (e.key === "Escape" && selection.on) {
        selection.stop();
        return;
      }
      const page = { PageDown: 1, PageUp: -1 }[e.key];
      if (page) {
        e.preventDefault();
        jump(s.scrollTop + page * (s.clientHeight - covered(s) * 1.3));
        return;
      }
      if (e.key === "Home" || e.key === "End") {
        e.preventDefault();
        jump(e.key === "Home" ? 0 : s.scrollHeight);
        return;
      }
      const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 2, ArrowUp: -2 }[e.key];
      if (!step) return;
      e.preventDefault();
      // Start from what is on screen when the last photo is far away.
      const r = cursor === null ? null : geo.rows[rowOf(geo, cursor)];
      const y = s.scrollTop - top;
      const seen = r && r.y + r.h > y && r.y < y + s.clientHeight;
      const from = geo.rows[Math.min(rowAt(geo, y + covered(s)) + (y > 0 ? 1 : 0), geo.rows.length - 1)].from;
      const i = !seen || cursor === null ? from : Math.abs(step) === 1 ? Math.min(tl.total - 1, Math.max(0, cursor + step)) : neighbourRow(geo, cursor, step > 0 ? 1 : -1);
      setCursor(i);
      setAsked((n) => n + 1);
      reveal(i, true);
      if (e.shiftKey && selection.on) selection.extend(i);
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [active, geo, cursor, top, tl.total, selection, jump, reveal]);

  // ── Mouse and touch, for all photos at once ──
  const press = useRef({ timer: 0, x: 0, y: 0, done: false });
  const at = (e: React.SyntheticEvent) => {
    const el = (e.target as Element).closest<HTMLElement>("[data-i]");
    const i = el ? Number(el.dataset.i) : -1;
    const item = i < 0 ? undefined : photo(i);
    return item ? { i, item } : null;
  };
  const stopPress = () => clearTimeout(press.current.timer);

  // Leaving for the albums: the pictures fly back into the card.
  const { albumId } = scope;
  useIsoLayoutEffect(() => {
    const root = canvas.current;
    if (!albumId || !root) return;
    return () => {
      const spots = new Map<string, Rect>();
      for (const el of root.querySelectorAll<HTMLElement>("[data-id]")) {
        const r = rectOf(el);
        if (r.y + r.h > 0 && r.y < innerHeight) spots.set(el.dataset.id ?? "", r);
      }
      leavePlaces(albumId, spots);
    };
  }, [albumId]);

  // Decided by the photos alone: the scale takes width away from the rows.
  const scale = tl.months.length > 2 && tl.total > 60;

  const tab = cursor !== null && cursor >= first && cursor < end ? cursor : first;
  const base = geo?.gap ?? 0;
  return (
    <>
      <div ref={scroller} className={cn("lq-page", styles.scroller, className)} onScroll={onScroll} inert={!active} data-selecting={selection.on || undefined} data-scale={scale || undefined}>
        {head}
        <div
          ref={canvas}
          className={styles.canvas}
          style={{ height: geo?.height }}
          onFocus={(e) => {
            const el = (e.target as Element).closest<HTMLElement>("[data-i]");
            if (el) setCursor(Number(el.dataset.i));
          }}
          onClick={(e) => {
            if ((e.metaKey || e.ctrlKey) && !selection.on) return; // a new tab
            const hit = at(e);
            if (!hit) return;
            e.preventDefault();
            if (press.current.done) press.current.done = false;
            else if (e.shiftKey) selection.extend(hit.i);
            else if (selection.on || (e.target as Element).closest("[data-check]")) selection.toggle(hit.i, hit.item);
            else onOpen(hit.i, hit.item);
          }}
          onPointerDown={(e) => {
            press.current.done = false;
            if (e.pointerType !== "touch") return;
            const hit = at(e);
            if (!hit) return;
            stopPress();
            Object.assign(press.current, { x: e.clientX, y: e.clientY });
            press.current.timer = window.setTimeout(() => {
              press.current.done = true;
              navigator.vibrate?.(12);
              selection.toggle(hit.i, hit.item);
            }, 430);
          }}
          onPointerMove={(e) => {
            if (Math.hypot(e.clientX - press.current.x, e.clientY - press.current.y) > 9) stopPress();
          }}
          onPointerUp={stopPress}
          onPointerCancel={stopPress}
          onContextMenu={(e) => (e.nativeEvent as PointerEvent).pointerType === "touch" && e.preventDefault()}
        >
          {geo?.months.slice(monthAt(geo, rows[0]?.y ?? 0), monthAt(geo, rows[rows.length - 1]?.y ?? 0) + 1).map((m) => (
            <div key={m.key} className={styles.month} style={{ top: m.y }}>
              {selection.on && (
                <button type="button" className={cn("focus-ring", styles.monthCheck)} aria-label={t("selectMonth", { month: f.month(m.key) })} onClick={() => selection.block(m.from, m.count)}>
                  <Check aria-hidden />
                </button>
              )}
              <h2>{f.month(m.key)}</h2>
              <small>{f.number(m.count)}</small>
            </div>
          ))}
          {rows.map((r) =>
            r.x.slice(0, -1).map((x, k) => {
              const i = r.from + k;
              const item = photo(i);
              return (
                <Tile
                  key={item?.id ?? i} i={i} item={item} album={albumId}
                  x={x} y={r.y} w={r.x[k + 1] - x - base} h={r.h}
                  away={i === away} tab={i === tab} picking={selection.on} picked={!!item && selection.items.has(item.id)}
                />
              );
            }),
          )}
        </div>
      </div>
      {geo && scale && <MonthRail geo={geo} top={top} scroller={scroller} onJump={jump} hidden={!active} />}
    </>
  );
}

interface TileProps {
  i: number;
  item: PhotoItem | undefined;
  album: string | null;
  x: number;
  y: number;
  w: number;
  h: number;
  away: boolean;
  tab: boolean;
  picking: boolean;
  picked: boolean;
}

const Tile = memo(function Tile({ i, item, album, x, y, w, h, away, tab, picking, picked }: TileProps) {
  const t = useTranslations("photos");
  const f = useFormat();
  const [broken, setBroken] = useState(false);
  const el = useRef<HTMLAnchorElement>(null);
  const id = item?.id;
  useIsoLayoutEffect(() => {
    if (el.current && album && id) arrive(el.current, album, id);
  }, [album, id]);
  const box = { left: x, top: y, width: w, height: h };
  if (!item) return <div className={styles.tile} data-i={i} style={box} />;
  const name = `${item.fileName}, ${f.day(item.takenAt)}`;
  return (
    <a
      ref={el} href={`/photos/view/${item.id}`} draggable={false} tabIndex={tab ? 0 : -1} data-i={i} data-id={item.id} data-picked={picked || undefined} data-away={away || undefined}
      role={picking ? "checkbox" : undefined} aria-checked={picking ? picked : undefined} aria-label={picking ? name : t("openItem", { name })}
      className={styles.tile} style={box}
      onKeyDown={(e) => {
        if (e.key !== " ") return; // links ignore the space bar
        e.preventDefault();
        e.currentTarget.click();
      }}
    >
      {broken ? (
        <span className={styles.broken}>
          <ImageOff aria-hidden />
        </span>
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={thumbOf(item.id)} alt="" draggable={false} decoding="async"
          ref={(im) => {
            if (im?.complete && im.naturalWidth) im.dataset.in = "now";
          }}
          onLoad={(e) => (e.currentTarget.dataset.in ??= "")}
          onError={() => setBroken(true)}
        />
      )}
      {item.isVideo && (
        <span className={styles.video}>
          <Play aria-hidden />
          {item.durationSeconds != null && duration(item.durationSeconds)}
        </span>
      )}
      <span data-check className={styles.check}>
        <Check aria-hidden />
      </span>
    </a>
  );
});
