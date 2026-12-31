import type { Timeline } from "./timeline";

// Rows of equal height that fill the width, month by month. Everything is
// known up front, so this is the real layout and never an estimate.

export interface Row {
  y: number;
  h: number;
  /** First photo, and the one after the last. */
  from: number;
  to: number;
  /** Left edge of each photo and, last, the right end of the row. The gap is inside. */
  x: number[];
}

export interface Block {
  key: string;
  /** Top of the month's heading. */
  y: number;
  from: number;
  count: number;
}

export interface Geometry {
  height: number;
  gap: number;
  rows: Row[];
  months: Block[];
}

export interface LayoutOptions {
  width: number;
  /** Wanted height of a row. */
  target: number;
  gap: number;
  /** Height of a month's heading. */
  heading: number;
}

/** Very wide or tall photos are cropped in the grid, or they would take a row or vanish in it. */
const shape = (r: number) => (r ? Math.min(3.4, Math.max(0.5, r / 100)) : 1);

export function layoutTimeline(tl: Timeline, { width, target, gap, heading }: LayoutOptions): Geometry {
  const rows: Row[] = [];
  const months: Block[] = [];
  let y = 0;

  const close = (from: number, to: number, sum: number, last: boolean) => {
    const n = to - from;
    let h = (width - gap * (n - 1)) / sum;
    // The end of a month stays at its size instead of blowing up two photos,
    // unless it nearly fills the row anyway.
    const fills = !last || h < target * 1.25;
    if (!fills) h = target;
    const x = [0];
    let at = 0;
    for (let i = from; i < to; i++) {
      at += shape(tl.ratios[i]) * h + gap;
      x.push(Math.round(at));
    }
    if (fills) x[n] = width + gap;
    h = Math.round(h);
    rows.push({ y, h, from, to, x });
    y += h + gap;
  };

  for (const m of tl.months) {
    months.push({ key: m.key, y, from: m.from, count: m.count });
    y += heading;
    const end = m.from + m.count;
    let from = m.from;
    let sum = 0;
    for (let i = m.from; i < end; i++) {
      const a = shape(tl.ratios[i]);
      const n = i - from;
      if ((sum + a) * target + gap * n >= width) {
        // Full. The photo that makes it so may as well start the next row,
        // whichever comes closer to the wanted height.
        const without = n ? (width - gap * (n - 1)) / sum / target : Infinity;
        const within = target / ((width - gap * n) / (sum + a));
        if (without < within) {
          close(from, i, sum, false);
          from = i;
          sum = a;
        } else {
          close(from, i + 1, sum + a, false);
          from = i + 1;
          sum = 0;
        }
      } else sum += a;
    }
    if (from < end) close(from, end, sum, true);
  }
  return { height: y, gap, rows, months };
}

/** Last entry whose `key` value is not above `v`. */
export function lastBelow<T>(list: T[], v: number, key: (t: T) => number): number {
  let a = 0;
  let b = list.length - 1;
  while (a < b) {
    const m = (a + b + 1) >> 1;
    if (key(list[m]) <= v) a = m;
    else b = m - 1;
  }
  return a;
}

export const rowAt = (g: Geometry, y: number) => lastBelow(g.rows, y, (r) => r.y);
export const rowOf = (g: Geometry, i: number) => lastBelow(g.rows, i, (r) => r.from);
export const monthAt = (g: Geometry, y: number) => lastBelow(g.months, y, (m) => m.y);

/** The photo above or below, by the middle of this one. */
export function neighbourRow(g: Geometry, i: number, step: 1 | -1): number {
  const r = rowOf(g, i);
  const row = g.rows[r];
  const next = g.rows[r + step];
  if (!next) return i;
  const k = i - row.from;
  const mid = (row.x[k] + row.x[k + 1]) / 2;
  let best = next.from;
  for (let j = next.from; j < next.to; j++) if (next.x[j - next.from] <= mid) best = j;
  return best;
}

/** What the floating header covers of a scroller. */
export const covered = (s: HTMLElement) => parseFloat(getComputedStyle(s).scrollPaddingTop) || 0;
