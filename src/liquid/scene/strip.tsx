"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { useIsMobile } from "@/hooks/use-mobile";
import { useRootScale } from "@/hooks/use-root-scale";
import { cn } from "@/lib/utils";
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
  /** On phones: a grid that scrolls with the page instead of a row. `height` gets the cell width in rem. */
  phoneGrid?: { columns: number; height: (width: number) => number };
  className?: string;
}

const GRID_GAP = 0.7;

/**
 * Sideways strip under the tabs: wheel, touch and arrow keys scroll it, and only
 * the cells on screen are mounted. Cells may have different widths.
 */
export function Strip({ items, render, label, height, gap = 0.85, phoneGrid, className }: Props) {
  const phone = useIsMobile();
  const rem = useRootScale() * 16;
  const box = useRef<HTMLDivElement>(null);
  const [span, setSpan] = useState({ from: 0, to: 24 });
  const [inner, setInner] = useState(0); // width of the phone grid, px
  const [current, setCurrent] = useState(0);
  const count = items.length;
  const columns = phone && phoneGrid ? phoneGrid.columns : 0;
  const gridHeight = phoneGrid?.height;

  const cells = useMemo(() => {
    if (columns) {
      const g = GRID_GAP * rem;
      const w = inner ? (inner - g * (columns - 1)) / columns : 0;
      const h = gridHeight!(w / rem) * rem;
      const list = items.map((_, i) => ({ x: (i % columns) * (w + g), y: Math.floor(i / columns) * (h + g), w }));
      return { list, h, size: Math.max(0, Math.ceil(count / columns) * (h + g) - g) };
    }
    let x = 0;
    const list = items.map((it) => {
      const c = { x, y: 0, w: it.width * rem };
      x += c.w + gap * rem;
      return c;
    });
    return { list, h: height * rem, size: Math.max(0, x - gap * rem) };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- gridHeight is a plain function of the width
  }, [items, columns, inner, rem, height, gap, count]);

  // ── which part is on screen
  useIso(() => {
    const el = box.current;
    if (!el) return;
    const scroller = columns ? el.closest<HTMLElement>("[data-scene-scroll]") : el;
    let raf = 0;
    const look = () => {
      raf = 0;
      if (columns) setInner(el.clientWidth);
      const start = columns ? -el.getBoundingClientRect().top : el.scrollLeft;
      const view = columns ? window.innerHeight : el.clientWidth;
      const spare = columns ? cells.h * 2 : view * 0.25;
      let from = 0;
      let to = cells.list.length;
      const pos = (i: number) => (columns ? cells.list[i].y : cells.list[i].x);
      const end = (i: number) => (columns ? cells.list[i].y + cells.h : cells.list[i].x + cells.list[i].w);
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
  }, [columns, cells]);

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
    if (!el || phone) return;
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
  }, [phone, slide]);

  // ── arrow keys: one tab stop, arrows move inside
  const wantFocus = useRef(-1);
  useEffect(() => {
    if (wantFocus.current < 0) return;
    const el = box.current?.querySelector<HTMLElement>(`[data-tile="${wantFocus.current}"]`);
    if (!el) return;
    wantFocus.current = -1;
    el.focus({ preventScroll: true });
  });
  const onKeyDown = (e: KeyboardEvent) => {
    if (!(e.target as HTMLElement).closest("[data-tile]") || e.altKey || e.ctrlKey || e.metaKey) return;
    const d = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: columns, ArrowUp: -columns, Home: -count, End: count }[e.key];
    if (!d) return;
    e.preventDefault();
    e.stopPropagation();
    const i = Math.min(Math.max(current + d, 0), count - 1);
    wantFocus.current = i;
    setCurrent(i);
    const el = box.current;
    if (!el || columns) return;
    const css = getComputedStyle(el);
    const c = cells.list[i];
    const at = glide.current.raf ? glide.current.to : el.scrollLeft;
    const left = c.x - c.w;
    const right = c.x + c.w * 2 + parseFloat(css.paddingLeft) + parseFloat(css.paddingRight) - el.clientWidth;
    if (Math.abs(d) === count) el.scrollLeft = d < 0 ? 0 : el.scrollWidth;
    else if (left < at) slide(left);
    else if (right > at) slide(right);
  };

  const { from, to } = { from: Math.min(span.from, count), to: Math.min(span.to, count) };
  const stop = current >= from && current < to ? current : from;
  const cellsOut = [];
  for (let i = from; i < to; i++) {
    const c = cells.list[i];
    cellsOut.push(
      <div key={items[i].key} role="listitem" className={styles.cell} style={{ transform: `translate(${c.x}px, ${c.y}px)`, width: c.w }}>
        {render(i, { width: c.w, clip: box, focus: { "data-tile": i, tabIndex: i === stop ? 0 : -1, onFocus: () => setCurrent(i) } })}
      </div>,
    );
  }
  return (
    <div ref={box} role="list" aria-label={label} className={cn(styles.strip, className)} data-grid={columns ? "" : undefined} onKeyDown={onKeyDown}>
      <div className={styles.track} style={columns ? { height: cells.size } : { width: cells.size, height: cells.h }}>
        {cellsOut}
      </div>
    </div>
  );
}
