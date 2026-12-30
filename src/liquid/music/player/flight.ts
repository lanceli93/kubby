import { useCallback, useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import { alignDiscs } from "./parts";

// The full view grows out of the pill and shrinks back into it. One number
// (0 = pill, 1 = whole screen) moves everything, so it can be caught, turned
// round or held by a finger at any point.

const OPEN_MS = 240;
const SHRINK_MS = 168; // the shape is home by then …
const HAND_OVER_MS = 52; // … and only then the pill takes over
const APPEAR_MS = 36;

const out = (k: number) => 1 - (1 - k) ** 3.4;
const both = (k: number) => 1 - (1 - k) ** 2.6;
const mix = (a: number, b: number, p: number) => a + (b - a) * p;
export const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

interface Places {
  pill: DOMRect;
  small?: DOMRect;
  w: number;
  h: number;
}

export function useFlight(root: RefObject<HTMLDivElement | null>, open: boolean, onThere: () => void, onGone: () => void) {
  const at = useRef({ p: 0, o: 0, raf: 0, places: null as Places | null });
  const done = useRef({ onThere, onGone });
  useEffect(() => {
    done.current = { onThere, onGone };
  });

  const measure = useCallback((): Places | null => {
    const pill = document.querySelector<HTMLElement>(".now-playing-bar:not([data-gone])");
    const b = pill?.getBoundingClientRect();
    if (!pill || !b?.width || still()) return null;
    const small = pill.querySelector("[data-disc]")?.getBoundingClientRect();
    return { pill: b, small, w: innerWidth, h: innerHeight };
  }, []);

  const apply = useCallback(() => {
    const el = root.current;
    if (!el) return;
    const { p, o, places: g } = at.current;
    const disc = el.querySelector<HTMLElement>("[data-slot] > [data-disc]");
    el.style.opacity = o < 1 ? String(o) : "";
    if (!g || p >= 1) {
      el.style.clipPath = "";
      el.style.removeProperty("--in");
      disc?.style.removeProperty("transform");
      disc?.style.removeProperty("--label");
      return;
    }
    const q = 1 - p;
    const r = g.pill;
    el.style.clipPath = `inset(${r.top * q}px ${(g.w - r.right) * q}px ${(g.h - r.bottom) * q}px ${r.left * q}px round ${(r.height / 2) * Math.min(1, q * 1.6)}px)`;
    el.style.setProperty("--in", String(Math.min(1, Math.max(0, (p - 0.45) / 0.5))));
    // Its place is read every time: words that arrive meanwhile move it aside.
    const big = disc?.parentElement?.getBoundingClientRect();
    if (disc && g.small && big?.width) { // no width: another view is shown
      const s = mix(g.small.width / big.width, 1, p);
      disc.style.transform = `translate(${(g.small.left - big.left) * q}px, ${(g.small.top - big.top) * q}px) scale(${s})`;
      disc.style.setProperty("--label", `${mix(84, 64, p)}%`);
    }
  }, [root]);

  const run = useCallback((to: 0 | 1) => {
    const s = at.current;
    cancelAnimationFrame(s.raf);
    s.places = measure();
    if (!s.places) s.p = 1; // nothing to grow out of: fade
    const p0 = s.p;
    const o0 = s.o;
    const way = Math.max(0.45, Math.abs(to - p0));
    const shape = s.places ? (to ? OPEN_MS : SHRINK_MS) * way : 0;
    const fade = s.places ? (to ? APPEAR_MS : HAND_OVER_MS) : 130;
    let t = 0;
    let last = 0;
    let frames = 0;
    const step = (now: number) => {
      // Mounting makes the first frames long; the movement must not lose its start to them.
      t += last ? Math.min(++frames < 3 ? 34 : 90, now - last) : 16;
      last = now;
      const k = shape ? Math.min(1, t / shape) : 1;
      if (s.places) s.p = to ? mix(p0, 1, out(k)) : p0 * (1 - both(k));
      s.o = to ? Math.min(1, o0 + t / fade) : k < 1 ? o0 : Math.max(0, o0 - (t - shape) / fade);
      const end = k >= 1 && s.o === to;
      if (end && to) {
        s.p = 1;
        s.places = null;
      }
      apply();
      if (!end) s.raf = requestAnimationFrame(step);
      else if (to) done.current.onThere();
      else done.current.onGone();
    };
    apply();
    s.raf = requestAnimationFrame(step);
  }, [measure, apply]);

  /** Held by a finger that has gone `dy` down. */
  const pull = useCallback((dy: number) => {
    const s = at.current;
    cancelAnimationFrame(s.raf);
    s.places ??= measure();
    if (!s.places) return;
    s.p = 1 - Math.min(0.9, Math.max(0, (dy / s.places.pill.top) * 0.85));
    s.o = 1;
    apply();
  }, [measure, apply]);

  const first = useRef(true);
  useLayoutEffect(() => {
    if (first.current) alignDiscs(root.current, document.querySelector(".now-playing-bar"));
    first.current = false;
    run(open ? 1 : 0);
  }, [open, run, root]);
  useEffect(() => {
    const s = at.current;
    return () => {
      cancelAnimationFrame(s.raf);
      first.current = true; // strict mode mounts twice
    };
  }, []);

  return { run, pull };
}
