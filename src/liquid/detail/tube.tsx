"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type MouseEvent, type PointerEvent as ReactPointerEvent, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { Glass } from "@/liquid/glass";
import type { TimelineMark } from "@/liquid/stage/marks";
import { useStageTimeline } from "@/liquid/stage/hooks";
import { useScrolledAway } from "./play-cluster";
import styles from "./detail.module.css";

// The glass tube of the dock and the lens that opens above it. What the beads
// stand for is up to the page: bookmarks of a film, episodes of a season.

/** The tube itself, its width and the size of a design pixel. */
export function useTubeSize() {
  const tube = useRef<HTMLElement | null>(null);
  const [size, setSize] = useState({ w: 0, u: 1 });
  useLayoutEffect(() => {
    const el = tube.current;
    if (!el) return;
    const read = () => setSize({ w: el.clientWidth, u: (parseFloat(getComputedStyle(document.documentElement).fontSize) || 16) / 16 });
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const hold = useCallback((el: HTMLElement | null) => {
    tube.current = el;
  }, []);
  return { tube, hold, size };
}

/** Position along the inside of the tube, 0..1, as the engine lays out the beads. */
export const inset = (at: number) => ({ "--at": at }) as CSSProperties;

interface TubeInput<M extends TimelineMark> {
  tube: RefObject<HTMLElement | null>;
  hold: (el: HTMLElement | null) => void;
  /** Design pixel, from useTubeSize. */
  u: number;
  duration: number;
  position: number | null;
  /** Stable while nothing changes. */
  marks: readonly M[];
  format: (at: number) => string;
  flat: boolean;
  /** The dock it sits in is leaving. */
  away?: boolean;
  /** Bead picked with the keyboard. */
  picked?: string | null;
  /** Bead that lights up without opening the lens. */
  glow?: string | null;
  onOpen: (mark: M) => void;
  /** Pressed where there is no bead. */
  onPlace: (at: number) => void;
  /** Takes over for fingers, which cannot hover: names the bead whose lens opens. */
  onTouch?: (at: number) => string;
  /** The lens opened by a finger is gone. */
  onTouchEnd?: () => void;
}

/** Pointer, fingers and keyboard on the tube. */
export function useTube<M extends TimelineMark>(p: TubeInput<M>) {
  const { tube, hold, marks, duration: D, u, flat, onTouchEnd } = p;
  const { select, dropIn, at, tubeRef: hand, lensRef, tipRef, iconRef, countOf, active: lit, light } =
    useStageTimeline({ duration: D, position: p.position, marks, formatTime: p.format, disabled: flat || !D });
  const tubeRef = useCallback(
    (el: HTMLElement | null) => {
      hold(el);
      hand(el);
    },
    [hold, hand],
  );

  // keyboard, and fingers: both name the bead themselves
  const [touched, setTouched] = useState<string | null>(null);
  const chosen = p.picked ?? touched;
  useEffect(() => {
    select(chosen);
    if (!chosen) return;
    return () => select(null);
  }, [chosen, select]);
  const glow = p.glow ?? null;
  useEffect(() => {
    light(glow);
  }, [glow, light]);
  useEffect(() => {
    if (!touched) return;
    const gone = () => {
      setTouched(null);
      onTouchEnd?.();
    };
    const off = (e: PointerEvent) => {
      if (!(e.target as Element).closest?.("[data-lens]") && !tube.current?.contains(e.target as Node)) gone();
    };
    document.addEventListener("pointerdown", off, true);
    document.addEventListener("scroll", gone, true);
    return () => {
      document.removeEventListener("pointerdown", off, true);
      document.removeEventListener("scroll", gone, true);
    };
  }, [touched, tube, onTouchEnd]);

  // the page scrolls: the tube leaves before it slides behind the header
  const [line, passed] = useScrolledAway<HTMLDivElement>(76);

  const byTouch = useRef(false);
  const onPointerDown = (e: ReactPointerEvent) => {
    byTouch.current = e.pointerType === "touch";
  };
  const onClick = (e: MouseEvent) => {
    const x = e.clientX;
    const r = tube.current!.getBoundingClientRect();
    if (byTouch.current) {
      const x0 = r.x + r.height / 2 + 5;
      const w = r.width - r.height - 10;
      if (p.onTouch) {
        setTouched(p.onTouch(Math.min(Math.max((x - x0) / w, 0), 1) * D));
        return;
      }
      const near = marks.map((b) => ({ b, d: Math.abs(x0 + (b.t / D) * w - x) })).sort((a, b) => a.d - b.d)[0];
      if (near && near.d < 20 * u) {
        if (touched === near.b.id) p.onOpen(near.b);
        else setTouched(near.b.id);
        return;
      }
    }
    const hit = at(x);
    const bead = hit && "id" in hit ? marks.find((b) => b.id === hit.id) : null;
    if (bead) {
      p.onOpen(bead);
      return;
    }
    p.onPlace(hit && "time" in hit ? hit.time : ((x - r.x) / r.width) * D);
  };

  return {
    dropIn,
    active: marks.find((b) => b.id === lit) ?? null,
    frame: { line, tubeRef, lensRef, tipRef, iconRef, countOf, onPointerDown, onClick, gone: passed || !!p.away },
  };
}

type Wiring = ReturnType<typeof useTube>["frame"];

interface FrameProps<M extends TimelineMark> extends Wiring {
  /** Where the floating layer goes: an element at the corner of the window, outside the scroller. */
  host: HTMLElement | null;
  label: string;
  flat: boolean;
  marks: readonly M[];
  /** On a bead; `count` > 1 when it stands for a crowd. */
  icon: (mark: M, count: number) => ReactNode;
  /** Content of the lens. */
  children: ReactNode;
  onLens: () => void;
  /** Words at the two ends. */
  start?: ReactNode;
  end?: ReactNode;
  /** Laid over the tube, placed with `inset`. */
  over?: ReactNode;
  /** Inside the tube where there is no WebGL2. */
  plain?: ReactNode;
}

export function TubeFrame<M extends TimelineMark>({
  line, tubeRef, lensRef, tipRef, iconRef, countOf, onPointerDown, onClick, gone, host, label, flat, marks, icon, children, onLens, start, end, over, plain,
}: FrameProps<M>) {
  return (
    <>
      <div ref={line} className={styles.timeline} data-glass-hidden={gone || undefined}>
        {start}
        <div className={styles.tubeBox}>
          <Glass ref={tubeRef} shape="track" layer="stage" className={styles.tube} role="group" aria-label={label} onPointerDown={onPointerDown} onClick={onClick}>
            {flat && plain}
          </Glass>
          {over}
        </div>
        {end}
      </div>
      {!flat && (
        <Overlay host={host}>
          {marks.map((m) => (
            <i key={m.id} ref={iconRef(m.id)} className={styles.bead}>
              {icon(m, countOf(m.id))}
            </i>
          ))}
          <div ref={tipRef} className={styles.tip} />
          <div ref={lensRef} data-lens className={styles.lens} onClick={onLens}>
            <div data-lens-text className={styles.lensText} onClick={(e) => e.stopPropagation()}>
              {children}
            </div>
          </div>
        </Overlay>
      )}
    </>
  );
}

/** Layer whose origin is the corner of the window: the engine writes window coordinates. */
const Overlay = ({ host, children }: { host: HTMLElement | null; children: ReactNode }) => host && createPortal(<div className={styles.overlay}>{children}</div>, host);
