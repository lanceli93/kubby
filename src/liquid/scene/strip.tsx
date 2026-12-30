"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { useTranslations } from "next-intl";
import { useIsMobile } from "@/hooks/use-mobile";
import { useRootScale } from "@/hooks/use-root-scale";
import { cn } from "@/lib/utils";
import { glide } from "./glide";
import styles from "./scene.module.css";

const useIso = typeof window === "undefined" ? useEffect : useLayoutEffect;

const onResize = (cb: () => void) => {
  window.addEventListener("resize", cb);
  return () => window.removeEventListener("resize", cb);
};
/** Height of the band under the tabs in rem, as in the demo: clamp(6.5rem, 15.8vh, 11.9rem). */
export function useStripHeight(): number {
  const scale = useRootScale();
  const vh = useSyncExternalStore(onResize, () => window.innerHeight, () => 940);
  return Math.min(11.9, Math.max(6.5, (vh * 0.158) / (16 * scale)));
}

export interface StripCell {
  /** px */
  width: number;
  /** Width of a standard cell, px; differs from `width` only in grids of mixed widths. */
  unit: number;
  /** Hand to useSceneTile(item, { clip }). */
  clip: RefObject<HTMLDivElement | null>;
  /** Spread on the focusable element of the cell. */
  focus: { "data-tile": number; tabIndex: number; onFocus: () => void };
}

interface Props {
  /** Widths in rem. */
  items: readonly { key: string; width: number }[];
  render: (index: number, cell: StripCell) => ReactNode;
  label: string;
  /** Height of the content in rem. */
  height: number;
  /** rem */
  gap?: number;
  /** Rows that scroll with the page instead of one that scrolls sideways. */
  grid?: StripGrid | null;
  /** Bring this cell on screen; `n` makes repeated requests distinct. */
  reveal?: { key: string; n: number } | null;
  className?: string;
}

export interface StripGrid {
  /** Fixed number of columns, or … */
  columns?: number;
  /** … the width a standard cell aims for, in rem; it is adjusted so that rows fill the line. */
  cell?: number;
  /** Height of the rows for a standard cell of this width, both in rem. */
  height: (width: number) => number;
  /** Cells that are not standard: their width in rem. */
  width?: (index: number, unit: number) => number;
  /** rem */
  gap?: number;
  /** Rows shown before "show all". */
  rows?: number;
  /** A cell that is among them; the rows then start with its own instead of the first. */
  from?: number;
  /** Words above them for the cells left out there. */
  above?: (count: number) => string;
}

const HERE = { current: null };

/**
 * Sideways strip under the tabs: wheel, touch and arrow keys scroll it. With
 * `grid` it wraps into rows. Only the cells on screen are mounted, and they may
 * have different widths.
 */
export function Strip({ items, render, label, height, gap = 0.85, grid, reveal, className }: Props) {
  const t = useTranslations("scene");
  const phone = useIsMobile();
  const rem = useRootScale() * 16;
  const box = useRef<HTMLDivElement>(null);
  const [span, setSpan] = useState({ from: 0, to: 24 });
  const [inner, setInner] = useState(0); // width of the grid, px
  const [current, setCurrent] = useState(0);
  const [open, setOpen] = useState(false);
  const wraps = !!grid;

  const cells = useMemo(() => {
    if (grid) {
      const g = (grid.gap ?? 0.7) * rem;
      const n = grid.columns ?? Math.max(1, Math.round((inner + g) / (grid.cell! * rem + g)));
      const unit = inner ? (inner - g * (n - 1)) / n : 0;
      const h = grid.height(unit / rem) * rem;
      let x = 0;
      let row = 0;
      const list = unit
        ? items.map((_, i) => {
            const w = grid.width ? Math.min(inner, grid.width(i, unit / rem) * rem) : unit;
            if (x > 0 && x + w > inner + 1) {
              x = 0;
              row++;
            }
            const c = { x, y: row * (h + g), w, row };
            x += w + g;
            return c;
          })
        : [];
      const all = list.length ? row + 1 : 0;
      const rows = open ? all : Math.min(all, grid.rows ?? all);
      const top = rows < all ? Math.min(list[grid.from ?? 0]?.row ?? 0, all - rows) : 0;
      const shown = rows < all ? list.filter((c) => c.row >= top && c.row < top + rows).map((c) => ({ ...c, y: c.y - top * (h + g) })) : list;
      return { list: shown, first: top ? list.findIndex((c) => c.row === top) : 0, h, unit, size: Math.max(0, rows * (h + g) - g), hidden: list.length - shown.length };
    }
    let x = 0;
    const list = items.map((it) => {
      const c = { x, y: 0, w: it.width * rem, row: 0 };
      x += c.w + gap * rem;
      return c;
    });
    return { list, first: 0, h: height * rem, unit: 0, size: Math.max(0, x - gap * rem), hidden: 0 };
  }, [items, grid, inner, rem, height, gap, open]);
  const { first } = cells; // the list may start further down
  const count = cells.list.length;

  // ── which part is on screen
  useIso(() => {
    const el = box.current;
    if (!el) return;
    const scroller = wraps ? el.closest<HTMLElement>("[data-scene-scroll]") : el;
    let raf = 0;
    const look = () => {
      raf = 0;
      if (wraps) setInner(el.clientWidth);
      const start = wraps ? -el.getBoundingClientRect().top : el.scrollLeft;
      const view = wraps ? window.innerHeight : el.clientWidth;
      const spare = wraps ? Math.max(cells.h * 1.2, view * 0.35) : view * 0.25;
      let from = 0;
      let to = cells.list.length;
      const pos = (i: number) => (wraps ? cells.list[i].y : cells.list[i].x);
      const end = (i: number) => (wraps ? cells.list[i].y + cells.h : cells.list[i].x + cells.list[i].w);
      while (from < to && end(from) < start - spare) from++;
      while (to > from && pos(to - 1) > start + view + spare) to--;
      setSpan((s) => (s.from === from && s.to === to ? s : { from, to }));
    };
    const soon = () => {
      raf ||= requestAnimationFrame(look);
    };
    look();
    scroller?.addEventListener("scroll", soon, { passive: true });
    const ro = new ResizeObserver(soon);
    ro.observe(el);
    return () => {
      cancelAnimationFrame(raf);
      scroller?.removeEventListener("scroll", soon);
      ro.disconnect();
    };
  }, [wraps, cells]);

  // ── wheel scrolls sideways
  const glide = useRef({ to: 0, raf: 0, at: 0 });
  const slide = useCallback((to: number) => {
    const el = box.current;
    if (!el) return;
    const g = glide.current;
    g.to = Math.min(Math.max(to, 0), el.scrollWidth - el.clientWidth);
    if (g.raf) return;
    let x = el.scrollLeft; // scrollLeft rounds, so keep our own
    g.at = performance.now();
    const step = (now: number) => {
      x += (g.to - x) * (1 - Math.exp(-(now - g.at) / 55));
      g.at = now;
      const done = Math.abs(g.to - x) < 0.6;
      el.scrollLeft = done ? g.to : x;
      g.raf = done ? 0 : requestAnimationFrame(step);
    };
    g.raf = requestAnimationFrame(step);
  }, []);
  useEffect(() => {
    const el = box.current;
    const g = glide.current;
    if (!el || phone || wraps) return;
    const wheel = (e: WheelEvent) => {
      if (e.ctrlKey || Math.abs(e.deltaX) > Math.abs(e.deltaY) || el.scrollWidth <= el.clientWidth) return;
      e.preventDefault();
      const px = e.deltaMode === 1 ? e.deltaY * 32 : e.deltaY;
      slide((g.raf ? g.to : el.scrollLeft) + px * 1.4);
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => {
      el.removeEventListener("wheel", wheel);
      cancelAnimationFrame(g.raf);
      g.raf = 0;
    };
  }, [phone, wraps, slide]);

  // ── unfolding puts rows above the ones on screen: they stay where they are
  const track = useRef<HTMLDivElement>(null);
  const stay = useRef<{ key: string; y: number } | null>(null);
  const unfold = () => {
    if (first > 0 && track.current) stay.current = { key: items[first].key, y: track.current.getBoundingClientRect().top };
    setCurrent((c) => c + first);
    setOpen(true);
  };
  useIso(() => {
    const at = stay.current;
    const page = track.current?.closest<HTMLElement>("[data-scene-scroll]");
    if (!at || !open || !page || !track.current) return;
    stay.current = null;
    const cell = cells.list[items.findIndex((x) => x.key === at.key)];
    if (cell) page.scrollTop += track.current.getBoundingClientRect().top + cell.y - at.y;
  }, [cells, open, items]);

  // ── arrow keys: one tab stop, arrows move inside
  const wantFocus = useRef(-1);
  useEffect(() => {
    if (wantFocus.current < 0) return;
    const el = box.current?.querySelector<HTMLElement>(`[data-tile="${wantFocus.current + first}"]`);
    if (!el) return;
    wantFocus.current = -1;
    el.focus({ preventScroll: true });
  });
  const onKeyDown = (e: KeyboardEvent) => {
    if (!(e.target as HTMLElement).closest("[data-tile]") || e.altKey || e.ctrlKey || e.metaKey) return;
    const i = wraps ? nextInGrid(cells.list, current, e.key) : Math.min(Math.max(current + ({ ArrowRight: 1, ArrowLeft: -1, Home: -count, End: count }[e.key] ?? NaN), 0), count - 1);
    if (!(i >= 0)) return; // not ours: up and down leave the strip
    e.preventDefault();
    e.stopPropagation();
    const d = i - current;
    wantFocus.current = i;
    setCurrent(i);
    const el = box.current;
    if (!el) return;
    if (wraps) {
      if (!phone) keepInView(track.current ?? el, cells.list[i].y, cells.h, rem);
      return;
    }
    const css = getComputedStyle(el);
    const c = cells.list[i];
    const at = glide.current.raf ? glide.current.to : el.scrollLeft;
    const left = c.x - c.w;
    const right = c.x + c.w * 2 + parseFloat(css.paddingLeft) + parseFloat(css.paddingRight) - el.clientWidth;
    if (e.key === "Home" || e.key === "End") el.scrollLeft = d < 0 ? 0 : el.scrollWidth;
    else if (left < at) slide(left);
    else if (right > at) slide(right);
  };

  // ── asked to show one cell
  useEffect(() => {
    if (!reveal) return;
    const i = items.findIndex((x) => x.key === reveal.key) - first;
    const el = box.current;
    if (i < -first || !el) return;
    if (!wraps) {
      slide((cells.list[i]?.x ?? 0) - 2 * rem);
      return;
    }
    const c = cells.list[i];
    if (c) keepInView(track.current ?? el, c.y, cells.h, rem, true);
    else if (inner) setOpen(true); // runs again with every row laid out
    // `cells` only matters while the row is still hidden
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reveal, open, inner > 0]);

  const { from, to } = { from: Math.min(span.from, count), to: Math.min(span.to, count) };
  const stop = current < count ? current : 0;
  const cellsOut = [];
  for (let i = 0; i < count; i++) {
    // the tab stop stays mounted, so the list can be entered from outside
    if ((i < from || i >= to) && !(wraps && i === stop)) continue;
    const c = cells.list[i];
    const tab = wraps || (stop >= from && stop < to) ? stop : from;
    cellsOut.push(
      <div key={items[first + i].key} role="listitem" className={styles.cell} style={{ transform: `translate(${c.x}px, ${c.y}px)`, width: c.w }}>
        {render(first + i, { width: c.w, unit: cells.unit, clip: wraps ? HERE : box, focus: { "data-tile": first + i, tabIndex: i === tab ? 0 : -1, onFocus: () => setCurrent(i) } })}
      </div>,
    );
  }
  return (
    <div className={cn(styles.strip, className)} ref={box} role="list" aria-label={label} data-grid={wraps ? "" : undefined} onKeyDown={onKeyDown}>
      {first > 0 && (
        <button type="button" className={cn(styles.all, styles.above, "focus-ring")} onClick={unfold}>
          {grid?.above?.(first)}
        </button>
      )}
      <div ref={track} className={styles.track} style={wraps ? { height: cells.size } : { width: cells.size, height: cells.h }}>
        {cellsOut}
      </div>
      {wraps && (cells.hidden > 0 || (open && !!grid?.rows)) && (
        <button type="button" className={cn(styles.all, "focus-ring")} aria-expanded={open} onClick={() => (open ? setOpen(false) : unfold())}>
          {open ? t("less") : t("showAll", { count: items.length })}
        </button>
      )}
    </div>
  );
}

type Cell = { x: number; y: number; w: number; row: number };

/** Index an arrow key leads to; -1 = out of the grid. */
function nextInGrid(list: readonly Cell[], from: number, key: string): number {
  const at = list[from];
  if (!at) return -1;
  if (key === "Home") return 0;
  if (key === "End") return list.length - 1;
  if (key === "ArrowLeft") return Math.max(0, from - 1);
  if (key === "ArrowRight") return Math.min(list.length - 1, from + 1);
  if (key !== "ArrowUp" && key !== "ArrowDown") return -1;
  const row = at.row + (key === "ArrowDown" ? 1 : -1);
  const mid = at.x + at.w / 2;
  let best = -1;
  let off = Infinity;
  list.forEach((c, i) => {
    const d = Math.abs(c.x + c.w / 2 - mid);
    if (c.row === row && d < off) [best, off] = [i, d];
  });
  return best;
}

/** Scroll the page so that a row of the grid is on screen, clear of the header. */
function keepInView(el: HTMLElement, y: number, h: number, rem: number, centre = false) {
  const page = el.closest<HTMLElement>("[data-scene-scroll]");
  if (!page) return;
  const top = el.getBoundingClientRect().top - page.getBoundingClientRect().top + y; // now, in the window
  const at = page.scrollTop;
  const high = page.clientHeight;
  if (centre) glide(page, at + top - (high - h) / 2);
  else if (top < 7.5 * rem) glide(page, at + top - 9 * rem);
  else if (top + h > high - 2 * rem) glide(page, at + top + h - high + 4 * rem);
}
