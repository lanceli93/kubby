import { useSyncExternalStore } from "react";
import { clamp, type Rect } from "./math";

// The window as the layouts on the stage see it.

export interface View {
  w: number;
  h: number;
  rem: number;
  /** Notch, px. */
  safe: number;
  /** Room for the music player at the bottom, px. */
  foot: number;
}

let view: View = { w: 0, h: 0, rem: 16, safe: 0, foot: 0 };
const ON_SERVER: View = { w: 1920, h: 940, rem: 16, safe: 0, foot: 0 };

/** env(safe-area-inset-top) in px; CSS only hands it out through layout. */
const safeTop = () => {
  const p = document.createElement("div");
  p.style.cssText = "position:fixed;visibility:hidden;padding-top:env(safe-area-inset-top)";
  document.body.append(p);
  const v = p.offsetHeight;
  p.remove();
  return v;
};

/** The same object until something changes. */
export const readView = (): View => {
  const css = getComputedStyle(document.documentElement);
  const rem = parseFloat(css.fontSize) || 16;
  const foot = (parseFloat(css.getPropertyValue("--np-space")) || 0) * rem;
  if (view.w !== innerWidth || view.h !== innerHeight || view.rem !== rem || view.foot !== foot) view = { w: innerWidth, h: innerHeight, rem, safe: safeTop(), foot };
  return view;
};

const watch = (cb: () => void) => {
  let id = 0;
  const f = () => {
    clearTimeout(id);
    id = window.setTimeout(cb, 60);
  };
  window.addEventListener("resize", f);
  const music = new MutationObserver(cb); // the player comes and goes
  music.observe(document.documentElement, { attributeFilter: ["data-np"] });
  return () => {
    clearTimeout(id);
    music.disconnect();
    window.removeEventListener("resize", f);
  };
};

export const useView = () => useSyncExternalStore(watch, readView, () => ON_SERVER);

/**
 * Where the cover of an album comes to rest: known before its page is there, so
 * the flying cover can aim for it. The page puts its sleeve in the same place;
 * the record next to it takes half as much again. Room for the player is always
 * kept, or the cover would jump when the music starts.
 */
export function sleeveBox({ w, h, rem, safe }: Pick<View, "w" | "h" | "rem" | "safe">): Rect {
  if (w < 768) {
    const s = Math.round(Math.min(w * 0.54, h * 0.4, 20 * rem));
    return { x: Math.round((w - s * 1.5) / 2), y: Math.round(5 * rem + safe), w: s, h: s };
  }
  const top = 5.5 * rem;
  const free = h - top - 5.75 * rem;
  const words = 15 * rem; // title, facts and buttons below it
  const s = Math.round(clamp(Math.min(h * 0.42, free - words, (w * 0.46) / 1.5), 11 * rem, 32 * rem));
  return { x: Math.round(2.6 * rem), y: Math.round(top + Math.max(0, free - s - words) * 0.45), w: s, h: s };
}
