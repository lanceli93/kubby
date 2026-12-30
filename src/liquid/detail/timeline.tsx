"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { useUnderSlab } from "@/liquid/stage/hooks";
import { cn } from "@/lib/utils";
import { clock } from "./format";
import { laneAt, makeBeads, onTube, total, type Bead, type Lane } from "./lanes";
import { TubeFrame, inset, useTube, useTubeSize } from "./tube";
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
  /** The dock it sits in is leaving. */
  away?: boolean;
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

  const { tube, hold, size } = useTubeSize();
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

  const open = (b: Bead) => {
    if (b.items.length === 1) p.play(bookmarkAt(b.items[0]));
    else p.onReveal(b.items[0].id);
  };
  const beadOf = (id: string | null) => (id && beads.find((b) => b.items.some((i) => i.id === id))?.id) || null;
  const { frame, active, dropIn } = useTube<Bead>({
    tube, hold, u: size.u, duration: D, position: p.position, marks: beads, format, flat: p.flat, away: p.away, picked: beadOf(p.picked), glow: beadOf(p.hovered), onOpen: open,
    onPlace: (s) => {
      const { lane, t: from } = laneAt(lanes, s);
      p.play({ disc: lane.disc, t: from });
    },
  });
  useEffect(() => {
    drop.current = dropIn;
  }, [dropIn]);
  const words = useUnderSlab<HTMLDivElement>();

  if (!D) return null;

  return (
    <TubeFrame<Bead>
      {...frame} host={p.host} flat={p.flat} marks={beads} label={t("timeline")} onLens={() => active && open(active)}
      icon={(b, count) => (b.items.length > 1 ? b.items.length : count > 1 ? count : look(b.items[0].iconType).icon)}
      end={<span className={styles.end} aria-hidden>{clock(D)}</span>}
      over={lanes.length > 1 && (
        <div ref={words} className={styles.lanes} aria-hidden>
          {lanes.map((l, i) => (
            <span key={l.disc} style={inset(l.start / D)} data-first={i === 0 || undefined}>
              {l.label}
            </span>
          ))}
        </div>
      )}
      plain={
        <>
          {p.position != null && <i className={styles.flatFill} style={inset(p.position / D)} />}
          {marks.map((b) => (
            <button
              key={b.id} type="button" className={styles.flatBead} style={{ ...inset(onTube(lanes, b) / D), background: look(b.iconType).color }}
              title={`${clock(b.timestampSeconds)} ${b.note ?? look(b.iconType).label}`}
              onClick={(e) => {
                e.stopPropagation();
                p.play(bookmarkAt(b));
              }}
            />
          ))}
        </>
      }
    >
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
    </TubeFrame>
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
