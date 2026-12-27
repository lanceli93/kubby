import { lerp, type Rect } from "./math";

// Where things stand in a box on the home shelf. Used for drawing it and for
// the posters that fly out of it or come back.

/** Height of a box / its width. */
export const BOX_RATIO = 0.74;

export const boxRadius = (r: Rect, rem: number) => Math.min(1.35 * rem, r.w * 0.075);
/** Height of the frosted front with the name. */
export const boxFront = (r: Rect, rem: number) => Math.min(Math.max(r.h * 0.27, 2.75 * rem), 4.4 * rem);

export interface Slot {
  /** Unrotated box of the poster, same space as `r`. */
  rect: Rect;
  rot: number;
}

/** Poster 0 stands in front, the others fan out left, right, left, right behind it. */
export function boxSlots(r: Rect, n: number, lit: number): Slot[] {
  const h = r.h * 0.84;
  const w = (h * 2) / 3;
  const sides = Math.ceil((n - 1) / 2);
  const reach = sides ? Math.min((r.w * 0.94 - w) / 2 / sides, w * 0.62) : 0;
  const lean = Math.min(1, 2 / Math.max(sides, 1)); // the outermost never lean further than two steps
  return Array.from({ length: n }, (_, i) => {
    const k = Math.ceil(i / 2) * (i % 2 ? -1 : 1);
    const a = Math.abs(k) * lean;
    const x = r.x + r.w / 2 + k * reach * lerp(0.94, 1.07, lit);
    const y = r.y + r.h * (0.045 + 0.028 * a * a - 0.035 * lit);
    return { rect: { x: x - w / 2, y, w, h }, rot: k * lean * lerp(0.042, 0.064, lit) };
  });
}
