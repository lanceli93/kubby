import type { Rect } from "./types";

// Moving pictures between two layouts: where one stands now, how to put
// another over it, and the hand-over between an album's card and its grid.

export const OPEN_MS = 260;
export const CLOSE_MS = 220;
export const OPEN_EASE = "cubic-bezier(.22,.9,.3,1)";
export const CLOSE_EASE = "cubic-bezier(.3,.7,.2,1)";

export const stillPlease = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

export const rectOf = (el: Element): Rect => {
  const r = el.getBoundingClientRect();
  return { x: r.left, y: r.top, w: r.width, h: r.height };
};

export interface Print {
  /** The whole picture, as if nothing were cut off. */
  whole: Rect;
  /** The part of it that shows. */
  seen: Rect;
  radius: number;
}

/** A picture of this proportion filling `cover` (like object-fit: cover), of which only `seen` shows. */
export function printIn(cover: Rect, seen: Rect, ratio: number, radius: number): Print {
  const w = Math.max(cover.w, cover.h * ratio);
  const h = w / ratio;
  return { whole: { x: cover.x + (cover.w - w) / 2, y: cover.y + (cover.h - h) / 2, w, h }, seen, radius };
}

/** Transform and clip that put a box (origin at its top left corner) exactly over a print. */
export function over(p: Print, box: Rect) {
  const s = p.whole.w / box.w;
  const cut = [p.seen.y - p.whole.y, p.whole.x + p.whole.w - p.seen.x - p.seen.w, p.whole.y + p.whole.h - p.seen.y - p.seen.h, p.seen.x - p.whole.x];
  return {
    transform: `translate(${p.whole.x - box.x}px, ${p.whole.y - box.y}px) scale(${s})`,
    clipPath: `inset(${cut.map((v) => `${Math.max(0, v / s)}px`).join(" ")} round ${p.radius / s}px)`,
  };
}

export const OPEN_CLIP = "inset(0px 0px 0px 0px round 0px)";

// ── Album card ↔ album grid ──
// The page that goes leaves the places of its pictures here, the page that
// comes picks them up in the same commit and starts from there.

let left: { album: string; at: number; places: Map<string, Rect> } | null = null;

export function leavePlaces(album: string, places: Map<string, Rect>) {
  if (places.size) left = { album, at: performance.now(), places };
}

/** Lets `el` start where its picture was a moment ago. `lift` is what has to rise above its neighbours for that. */
export function arrive(el: HTMLElement, album: string, id: string, lift = el) {
  // The new page may still have to load its photos.
  if (!left || left.album !== album || performance.now() - left.at > 900 || stillPlease()) return;
  const from = left.places.get(id);
  if (!from) return;
  left.places.delete(id);
  const to = rectOf(el);
  if (!to.w) return;
  const s = Math.max(from.w / to.w, from.h / to.h);
  const own = getComputedStyle(el).transform;
  const x = from.x + from.w / 2 - to.x - to.w / 2;
  const y = from.y + from.h / 2 - to.y - to.h / 2;
  lift.style.zIndex = "2";
  const a = el.animate([{ transform: `translate(${x}px, ${y}px) scale(${s})` }, { transform: own === "none" ? "translate(0px, 0px) scale(1)" : own }], { duration: 280, easing: OPEN_EASE });
  a.onfinish = a.oncancel = () => lift.style.removeProperty("z-index");
}
