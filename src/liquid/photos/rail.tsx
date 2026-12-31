"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { useTranslations } from "next-intl";
import { useRootScale } from "@/hooks/use-root-scale";
import { cn } from "@/lib/utils";
import { Glass } from "../glass";
import { useFormat } from "./format";
import { covered, monthAt, type Geometry } from "./layout";
import styles from "./photos.module.css";

/**
 * Scale of months along the right edge. A place on it is the same share of the
 * way through the page, so years with many photos take more room.
 */
export function MonthRail({ geo, top, scroller, onJump, hidden }: {
  geo: Geometry;
  /** Where the photos begin inside the scroller. */
  top: number;
  scroller: RefObject<HTMLDivElement | null>;
  onJump: (y: number) => void;
  hidden: boolean;
}) {
  const t = useTranslations("photos");
  const f = useFormat();
  const u = useRootScale();
  const rail = useRef<HTMLDivElement>(null);
  const mark = useRef<HTMLDivElement>(null);
  const grab = useRef<{ dy: number } | null>(null);
  const [box, setBox] = useState({ h: 0, range: 1, lead: 0 });
  const [month, setMonth] = useState(0);
  const [hover, setHover] = useState<number | null>(null);
  const [moving, setMoving] = useState(false);
  const [held, setHeld] = useState(false);

  // The month under the header at a scroll position.
  const monthFor = (y: number) => {
    const s = scroller.current;
    return monthAt(geo, y - top + (s ? covered(s) : 0) + 4 * u);
  };

  useEffect(() => {
    const s = scroller.current;
    const r = rail.current;
    if (!s || !r) return;
    let timer = 0;
    const place = () => {
      const range = Math.max(1, s.scrollHeight - s.clientHeight);
      const y = (s.scrollTop / range) * r.clientHeight;
      if (mark.current) mark.current.style.transform = `translateY(${y}px)`;
      setMonth(monthFor(s.scrollTop));
      return range;
    };
    const onScroll = () => {
      place();
      setMoving(true);
      clearTimeout(timer);
      timer = window.setTimeout(() => setMoving(false), 900);
    };
    const measure = () => setBox({ h: r.clientHeight, range: place(), lead: top - covered(s) });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(r);
    s.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      clearTimeout(timer);
      ro.disconnect();
      s.removeEventListener("scroll", onScroll);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- monthFor reads geo, top and u
  }, [geo, top, u, scroller]);

  // Where a month's heading passes under the header, as a place on the scale.
  const yOf = (y: number) => Math.min(1, (y + box.lead) / box.range) * box.h;

  // Labels and ticks that keep clear of each other.
  const years: { y: number; label: string }[] = [];
  const ticks: number[] = [];
  let year = "";
  for (const [i, m] of geo.months.entries()) {
    const y = yOf(i ? m.y : 0);
    const own = m.key.slice(0, 4);
    if (own !== year) {
      year = own;
      if (!years.length || y - years[years.length - 1].y >= 19 * u) {
        years.push({ y, label: own });
        continue;
      }
    }
    const near = years[years.length - 1];
    if (y - (ticks[ticks.length - 1] ?? -99) >= 5 * u && y - near.y >= 9 * u) ticks.push(y);
  }
  // a tick right above a year would touch it
  const clear = ticks.filter((y) => !years.some((l) => l.y > y && l.y - y < 9 * u));

  const at = (e: React.PointerEvent) => {
    const r = rail.current?.getBoundingClientRect();
    return r ? Math.min(1, Math.max(0, (e.clientY - r.top - (grab.current?.dy ?? 0)) / r.height)) : 0;
  };
  const drop = () => {
    grab.current = null;
    setHeld(false);
  };

  // While the mouse is over the scale the bubble says where a click would lead.
  const peek = hover !== null && !held;
  const shown = geo.months[Math.min(peek ? monthFor(hover * box.range) : month, geo.months.length - 1)];
  const on = moving || held || peek;
  const words = (
    <Glass shape="pill" style={peek ? { top: `${hover * 100}%` } : undefined} data-on={on || undefined} data-peek={peek || undefined} className={styles.bubble} aria-hidden>
      {f.month(shown.key)}
    </Glass>
  );

  return (
    <div
      ref={rail} role="slider" tabIndex={hidden ? -1 : 0} aria-orientation="vertical" aria-label={t("timelineNav")}
      aria-valuemin={0} aria-valuemax={geo.months.length - 1} aria-valuenow={month} aria-valuetext={f.month(geo.months[Math.min(month, geo.months.length - 1)].key)}
      data-on={on || undefined} data-held={held || undefined}
      className={cn("focus-ring", styles.rail)}
      onPointerDown={(e) => {
        if (e.button) return;
        e.preventDefault();
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // already released
        }
        // Taking the handle must not move it; anywhere else jumps there.
        const m = mark.current?.getBoundingClientRect();
        const reach = e.pointerType === "touch" ? 30 : 7;
        const dy = m ? e.clientY - m.top : 99;
        grab.current = { dy: Math.abs(dy) < reach ? dy : 0 };
        setHeld(true);
        if (!grab.current.dy) onJump(at(e) * box.range);
      }}
      onPointerMove={(e) => {
        if (grab.current) onJump(at(e) * box.range);
        else if (e.pointerType === "mouse") setHover(at(e));
      }}
      onPointerUp={drop}
      onPointerCancel={drop}
      onPointerLeave={() => setHover(null)}
      onKeyDown={(e) => {
        const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1, PageDown: 12, PageUp: -12, Home: -1e9, End: 1e9 }[e.key];
        if (!step) return;
        e.preventDefault();
        const m = geo.months[Math.min(geo.months.length - 1, Math.max(0, month + step))];
        const s = scroller.current;
        onJump(m.y + top - (s ? covered(s) : 0));
      }}
    >
      {clear.map((y) => (
        <i key={y} style={{ top: y }} />
      ))}
      {years.map((l) => (
        <span key={l.label} style={{ top: l.y }}>
          {l.label}
        </span>
      ))}
      <div ref={mark} className={styles.mark}>
        <b />
        {!peek && words}
      </div>
      {peek && words}
    </div>
  );
}
