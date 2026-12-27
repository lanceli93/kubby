"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { useTranslations } from "next-intl";
import { Glass } from "@/liquid/glass";
import { useStageTimeline, useUnderSlab } from "@/liquid/stage/hooks";
import { cn } from "@/lib/utils";
import { clock } from "./format";
import { laneAt, makeBeads, onTube, total, type Bead, type Lane } from "./lanes";
import type { BookmarkLook } from "./bookmark-look";
import type { PlayAt } from "./use-play";
import { bookmarkAt } from "./use-play";
import type { Bookmark } from "./types";
import styles from "./detail.module.css";

interface Props {
  /** Where the floating layer goes: an element at the corner of the window, outside the scroller. */
  host: HTMLElement | null;
  lanes: Lane[];
  bookmarks: Bookmark[];
  /** False until the first answer: later additions fall into the tube. */
  loaded: boolean;
  /** Resume point in seconds along the tube. */
  position: number | null;
  look: (type: string | null | undefined) => BookmarkLook;
  /** Something covers the page; new bookmarks wait until it is gone. */
  held: boolean;
  /** Bookmark picked with the keyboard. */
  picked: string | null;
  /** Bookmark under the pointer in the strip: its bead lights up. */
  hovered: string | null;
  flat: boolean;
  play: (at: PlayAt) => void;
  onEdit: (b: Bookmark) => void;
  onRemove: (b: Bookmark) => void;
  /** Show this bookmark in the strip below. */
  onReveal: (id: string) => void;
}

const LIST = 5;

/** Glass tube with the bookmarks in it, and the lens that opens above a bead. */
export function Timeline(p: Props) {
  const t = useTranslations("detail");
  const { lanes, look } = p;
  const D = total(lanes);

  const [marks, setMarks] = useState(p.bookmarks);
  if (!p.held && marks !== p.bookmarks) setMarks(p.bookmarks);

  const [size, setSize] = useState({ w: 0, u: 1 });
  const color = useCallback((type: string | null | undefined) => look(type).color, [look]);
  const beads = useMemo(() => makeBeads(marks, lanes, size.w, size.u, color), [marks, lanes, size, color]);
  const format = useCallback(
    (s: number) => {
      const { lane, t: at } = laneAt(lanes, s);
      return lanes.length > 1 ? `${lane.label}  ${clock(at)}` : clock(at);
    },
    [lanes],
  );

  const known = useRef<Set<string> | null>(null);
  // `dropIn` has to come before the effect inside useStageTimeline that adds the bead
  const drop = useRef<(id: string) => void>(() => {});
  useEffect(() => {
    if (!p.loaded) return;
    const ids = new Set(marks.map((b) => b.id));
    const fresh = known.current ? marks.filter((b) => !known.current!.has(b.id)) : [];
    known.current = ids;
    if (fresh.length === 1) {
      const bead = beads.find((b) => b.items.includes(fresh[0]));
      if (bead?.items.length === 1) drop.current(bead.id);
    }
  }, [marks, beads, p.loaded]);

  const tl = useStageTimeline({ duration: D, position: p.position, marks: beads, formatTime: format, disabled: p.flat || !D });
  const { select, dropIn, at, tubeRef: hand, lensRef, tipRef, iconRef, countOf, active: lit, light } = tl;
  const tube = useRef<HTMLElement | null>(null);
  const tubeRef = useCallback(
    (el: HTMLElement | null) => {
      tube.current = el;
      hand(el);
    },
    [hand],
  );
  useEffect(() => {
    drop.current = dropIn;
  }, [dropIn]);

  useLayoutEffect(() => {
    const el = tube.current;
    if (!el) return;
    const read = () => setSize({ w: el.clientWidth, u: (parseFloat(getComputedStyle(document.documentElement).fontSize) || 16) / 16 });
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // keyboard, and fingers: both name the bead themselves
  const [touched, setTouched] = useState<string | null>(null);
  const chosen = p.picked ? (beads.find((b) => b.items.some((i) => i.id === p.picked))?.id ?? null) : touched;
  useEffect(() => {
    select(chosen);
    if (!chosen) return;
    return () => select(null);
  }, [chosen, select]);
  const glow = p.hovered ? (beads.find((b) => b.items.some((i) => i.id === p.hovered))?.id ?? null) : null;
  useEffect(() => {
    light(glow);
  }, [glow, light]);
  useEffect(() => {
    if (!touched) return;
    const off = (e: PointerEvent) => {
      if (!(e.target as Element).closest?.("[data-lens]") && !tube.current?.contains(e.target as Node)) setTouched(null);
    };
    const gone = () => setTouched(null);
    document.addEventListener("pointerdown", off, true);
    document.addEventListener("scroll", gone, true);
    return () => {
      document.removeEventListener("pointerdown", off, true);
      document.removeEventListener("scroll", gone, true);
    };
  }, [touched]);

  // on phones the page scrolls: the tube leaves before it slides behind the header
  const line = useRef<HTMLDivElement>(null);
  const [gone, setGone] = useState(false);
  useEffect(() => {
    if (!line.current) return;
    const io = new IntersectionObserver(([e]) => setGone(!e.isIntersecting), { rootMargin: "-76px 0px 0px 0px", threshold: 0.9 });
    io.observe(line.current);
    return () => io.disconnect();
  }, []);

  const words = useUnderSlab<HTMLDivElement>();
  const byTouch = useRef(false);
  const open = (b: Bead) => {
    if (b.items.length === 1) p.play(bookmarkAt(b.items[0]));
    else p.onReveal(b.items[0].id);
  };
  const press = (x: number) => {
    const r = tube.current!.getBoundingClientRect();
    if (byTouch.current) {
      const x0 = r.x + r.height / 2 + 5;
      const w = r.width - r.height - 10;
      const near = beads.map((b) => ({ b, d: Math.abs(x0 + (b.t / D) * w - x) })).sort((a, b) => a.d - b.d)[0];
      if (near && near.d < 20 * size.u) {
        if (touched === near.b.id) open(near.b);
        else setTouched(near.b.id);
        return;
      }
    }
    const hit = at(x);
    const bead = hit && "id" in hit ? beads.find((b) => b.id === hit.id) : null;
    if (bead) {
      open(bead);
      return;
    }
    const s = hit && "time" in hit ? hit.time : ((x - r.x) / r.width) * D;
    const { lane, t: from } = laneAt(lanes, s);
    p.play({ disc: lane.disc, t: from });
  };

  const active = beads.find((b) => b.id === lit) ?? null;
  if (!D) return null;
  const inset = (s: number) => ({ "--at": s / D }) as CSSProperties;

  return (
    <>
      <div ref={line} className={styles.timeline} data-glass-hidden={gone || undefined}>
        <span className={styles.end} aria-hidden>{clock(0)}</span>
        <div className={styles.tubeBox}>
          <Glass
            ref={tubeRef}
            shape="track"
            layer="stage"
            className={styles.tube}
            role="group"
            aria-label={t("timeline")}
            onPointerDown={(e: React.PointerEvent) => {
              byTouch.current = e.pointerType === "touch";
            }}
            onClick={(e: React.MouseEvent) => press(e.clientX)}
          >
            {p.flat && p.position != null && <i className={styles.flatFill} style={inset(p.position)} />}
            {p.flat && marks.map((b) => (
              <button
                key={b.id} type="button" className={styles.flatBead} style={{ ...inset(onTube(lanes, b)), background: look(b.iconType).color }}
                title={`${clock(b.timestampSeconds)} ${b.note ?? look(b.iconType).label}`}
                onClick={(e) => {
                  e.stopPropagation();
                  p.play(bookmarkAt(b));
                }}
              />
            ))}
          </Glass>
          {lanes.length > 1 && (
            <div ref={words} className={styles.lanes} aria-hidden>
              {lanes.map((l, i) => (
                <span key={l.disc} style={inset(l.start)} data-first={i === 0 || undefined}>
                  {l.label}
                </span>
              ))}
            </div>
          )}
        </div>
        <span className={cn(styles.end, styles.endRight)} aria-hidden>{clock(D)}</span>
      </div>
      {!p.flat && (
        <Overlay host={p.host}>
          {beads.map((b) => (
            <i key={b.id} ref={iconRef(b.id)} className={styles.bead}>
              {b.items.length > 1 ? b.items.length : countOf(b.id) > 1 ? countOf(b.id) : look(b.items[0].iconType).icon}
            </i>
          ))}
          <div ref={tipRef} className={styles.tip} />
          <div
            ref={lensRef}
            data-lens
            className={styles.lens}
            onClick={() => active && open(active)}
          >
            <div data-lens-text className={styles.lensText} onClick={(e) => e.stopPropagation()}>
              {active && active.items.length === 1 && (
                <One
                  b={active.items[0]} look={look} disc={lanes.length > 1 ? (lanes.find((l) => l.disc === (active.items[0].discNumber ?? 1))?.label ?? null) : null}
                  onPlay={() => p.play(bookmarkAt(active.items[0]))}
                  onEdit={() => p.onEdit(active.items[0])}
                  onRemove={() => p.onRemove(active.items[0])}
                />
              )}
              {active && active.items.length > 1 && (
                <>
                  <div className={styles.lensHead}>
                    <span>{t("bookmarkCount", { count: active.items.length })}</span>
                    <time>{clock(active.items[0].timestampSeconds)}</time>
                  </div>
                  <ul className={styles.lensList}>
                    {active.items.slice(0, LIST).map((b) => (
                      <li key={b.id}>
                        <button type="button" className="focus-ring" onClick={() => p.play(bookmarkAt(b))}>
                          <i style={{ color: look(b.iconType).color }}>{look(b.iconType).icon}</i>
                          <span>{b.note || look(b.iconType).label}</span>
                          <time>{clock(b.timestampSeconds)}</time>
                        </button>
                      </li>
                    ))}
                  </ul>
                  {active.items.length > LIST && (
                    <button type="button" className={cn(styles.lensMore, "focus-ring")} onClick={() => p.onReveal(active.items[LIST].id)}>
                      {t("moreBelow", { count: active.items.length - LIST })}
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        </Overlay>
      )}
    </>
  );
}

function One({ b, look, disc, onPlay, onEdit, onRemove }: { b: Bookmark; look: Props["look"]; disc: string | null; onPlay: () => void; onEdit: () => void; onRemove: () => void }) {
  const t = useTranslations("detail");
  const { icon, color, label } = look(b.iconType);
  return (
    <>
      <button type="button" className={cn(styles.lensHead, "focus-ring")} style={{ color }} onClick={onPlay} aria-label={t("playFrom", { time: clock(b.timestampSeconds) })}>
        <i>{icon}</i>
        <span>{label}</span>
        <time>
          {disc && <small>{disc}</small>}
          {clock(b.timestampSeconds)}
        </time>
      </button>
      {b.note && <p className={styles.lensNote}>{b.note}</p>}
      <div className={styles.lensFoot}>
        <div>{b.tags?.map((x) => <s key={x}>{x}</s>)}</div>
        <button type="button" className="focus-ring" onClick={onEdit}>{t("edit")}</button>
        <button type="button" className="focus-ring" onClick={onRemove}>{t("delete")}</button>
      </div>
    </>
  );
}

/** Layer whose origin is the corner of the window: the engine writes window coordinates. */
const Overlay = ({ host, children }: { host: HTMLElement | null; children: React.ReactNode }) => host && createPortal(<div className={styles.overlay}>{children}</div>, host);
