// Eased scrolling written on the main thread. The stage draws the pictures and
// the page draws the words under them; native smooth scrolling moves the words
// ahead of the canvas, this keeps both in the same frame.

interface Glide {
  to: number;
  x: number;
  at: number;
  raf: number;
}
const running = new WeakMap<HTMLElement, Glide>();
const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Where the scroller is headed, or where it is. */
export const glideTarget = (el: HTMLElement) => running.get(el)?.to ?? el.scrollTop;

export function stopGlide(el: HTMLElement) {
  const g = running.get(el);
  if (!g) return;
  cancelAnimationFrame(g.raf);
  running.delete(el);
}

/** `ms` is the time constant: 55 follows the wheel, 110 suits jumps. */
export function glide(el: HTMLElement, to: number, ms = 110) {
  to = Math.min(Math.max(to, 0), el.scrollHeight - el.clientHeight);
  if (still()) {
    stopGlide(el);
    el.scrollTop = to;
    return;
  }
  const g = running.get(el);
  if (g) {
    g.to = to;
    return;
  }
  const n: Glide = { to, x: el.scrollTop, at: performance.now(), raf: 0 };
  const step = (now: number) => {
    n.x += (n.to - n.x) * (1 - Math.exp(-Math.max(now - n.at, 0) / ms));
    n.at = now;
    const done = Math.abs(n.to - n.x) < 0.6;
    el.scrollTop = done ? n.to : n.x; // scrollTop rounds, so x is kept apart
    if (done) running.delete(el);
    else n.raf = requestAnimationFrame(step);
  };
  n.raf = requestAnimationFrame(step);
  running.set(el, n);
}

/** Scroll so that `target` starts `space` px below the top edge. */
export function glideIntoView(target: HTMLElement, space: number) {
  const el = target.closest<HTMLElement>("[data-scene-scroll]");
  if (el) glide(el, el.scrollTop + target.getBoundingClientRect().top - el.getBoundingClientRect().top - space);
}
