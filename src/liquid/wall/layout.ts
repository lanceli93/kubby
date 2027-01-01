import { BOX_RATIO } from "../stage/box";
import { clamp, type Rect } from "../stage/math";
import type { WallLayout } from "../stage/types";

export interface LayoutInput {
  width: number;
  height: number;
  rem: number;
  /** Notch, px. */
  safe?: number;
  /** Taken by the music player at the bottom, px. */
  foot?: number;
  /** Items in the main grid. */
  count: number;
  /** Landscape cards in one row before the grid (continue watching). */
  lead?: number;
  /** Everything is landscape (the "continue" tab). */
  wide?: boolean;
  /** A line of text (person's name, section title) above the grid. */
  heading?: boolean;
  /** A second grid below, e.g. favourite people. */
  second?: number;
  /** Two lines of text under every poster. */
  caption?: boolean;
  /** The library name has a row of its own (narrow screens). */
  bar?: boolean;
  /** The items are libraries, then a few films: see `shelfPlan`. */
  shelf?: ShelfPlan;
  /** Covers instead of posters. */
  square?: boolean;
}

const CAPTION = 2.55; // rem
const HEADING = 2.1;
const ROW_GAP = 1.15;
const gapOf = (width: number, rem: number) => Math.round((width < 640 ? 0.5 : 0.75) * rem);

interface Section {
  start: number;
  count: number;
  cols: number;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Text under each tile. */
  cap: number;
  gap: number;
}

export interface WallGeometry extends WallLayout {
  readonly gap: number;
  readonly pad: number;
  readonly cols: number;
  /** y of each heading line, content px. */
  readonly headings: number[];
  readonly sections: readonly Section[];
}

/** How many landscape cards fit in the lead row at this size. */
export function leadCapacity(width: number, height: number, rem: number): number {
  const cols = columnsFor(width, height, rem);
  return Math.max(2, Math.round(cols * 0.68));
}

function columnsFor(width: number, height: number, rem: number, square = false): number {
  const gap = 0.75 * rem;
  const aw = width - 2 * padOf(width, rem);
  if (width < 640) return square ? 2 : 3;
  // three full rows below the controls, like a shelf you can take in at a glance
  const h = (height - topOf(width, rem) - 1.6 * rem - 2 * gap) / 3;
  // covers are low: here the lines below them count
  const w = square ? clamp(h - CAPTION * rem, 9.5 * rem, 16 * rem) : clamp((h * 2) / 3, 6.4 * rem, 15 * rem);
  return clamp(Math.round((aw + gap) / (w + gap)), 4, 24);
}

export const padOf = (width: number, rem: number) => (width < 640 ? 0.75 : 1.75) * rem;
/** Controls take one row on desktop, two on phones. */
export const topOf = (width: number, rem: number, safe = 0, bar = false) => (width < 640 ? 6.95 : 5.15) * rem + (width < 640 ? safe : 0) + (bar ? (width < 640 ? 3.4 : 2.9) * rem : 0);

export function makeLayout(o: LayoutInput): WallGeometry {
  const { width: W, height: H, rem, count } = o;
  const pad = padOf(W, rem);
  const top = topOf(W, rem, o.safe, o.bar);
  const phone = W < 640;
  const gap = gapOf(W, rem);
  const aw = W - 2 * pad;
  const cols = columnsFor(W, H, rem, o.square);
  const tileW = (aw - (cols - 1) * gap) / cols;
  const tall = o.square ? 1 : 1.5;
  const sections: Section[] = [];
  const headings: number[] = [];
  let y = top;
  let start = 0;
  const lead = o.lead ?? 0;

  const capH = o.caption ? CAPTION * rem : 0;
  const grid = (n: number, c: number, w: number, h: number, x = pad, cap = 0, g = gap) => {
    sections.push({ start, count: n, cols: c, x, y, w, h, cap, gap: g });
    start += n;
    const rows = Math.ceil(n / c);
    y += rows * (h + cap) + Math.max(0, rows - 1) * g;
  };

  if (lead) {
    const n = leadCapacity(W, H, rem);
    const w = (aw - (n - 1) * gap) / n;
    grid(Math.min(lead, n), n, w, (w * 9) / 16);
    y += 1.25 * gap;
  }
  if (o.heading) {
    headings.push(y);
    y += 2.6 * rem;
  }
  if (o.shelf) {
    const p = o.shelf;
    y = p.y;
    grid(p.boxes, p.cols, p.w, p.h, (W - p.cols * p.w - (p.cols - 1) * p.gap) / 2, 0, p.gap);
    for (const row of p.rows) {
      y += ROW_GAP * rem;
      headings.push(y);
      y += HEADING * rem;
      if (row.kind === "continue") grid(row.count, row.cols, row.w, (row.w * 9) / 16);
      else grid(row.count, cols, tileW, tileW * tall, pad, capH);
    }
  } else if (o.wide) {
    const c = phone ? 1 : clamp(Math.round(cols * 0.42), 2, 6);
    const w = (aw - (c - 1) * gap) / c;
    grid(count, c, w, (w * 9) / 16);
  } else {
    // a handful of results: bigger tiles in the middle instead of a lonely row in the corner
    const few = !phone && !lead && !o.second && count > 0 && count <= cols;
    if (few) {
      const cap = tileW * (o.square ? 1.4 : count > 6 ? 1.42 : 1.9);
      const w = Math.min((aw - (count - 1) * gap) / count, cap);
      const h = w * tall;
      const x = o.heading ? pad : (W - (count * w + (count - 1) * gap)) / 2;
      const free = H - y - h - 1.6 * rem;
      if (free > 0 && !o.heading) y += free * 0.42;
      grid(count, count, w, h, x, capH);
    } else grid(count, cols, tileW, tileW * tall, pad, capH);
  }
  if (o.second) {
    y += 1.4 * rem;
    headings.push(y);
    y += 2.6 * rem;
    grid(o.second, cols, tileW, tileW * tall, pad, capH);
  }

  const total = start;
  const cell = (i: number): [Section, number] | null => {
    for (const s of sections) if (i >= s.start && i < s.start + s.count) return [s, i - s.start];
    return null;
  };
  const rect = (i: number): Rect => {
    const c = cell(i);
    if (!c) return { x: 0, y: 0, w: 1, h: 1 };
    const [s, k] = c;
    return { x: s.x + (k % s.cols) * (s.w + s.gap), y: s.y + Math.floor(k / s.cols) * (s.h + s.cap + s.gap), w: s.w, h: s.h };
  };
  const at = (s: Section, x: number, yy: number, clampIn: boolean): number => {
    let c = Math.floor((x - s.x + s.gap / 2) / (s.w + s.gap));
    let r = Math.floor((yy - s.y + s.gap / 2) / (s.h + s.cap + s.gap));
    const rows = Math.ceil(s.count / s.cols);
    if (clampIn) {
      c = clamp(c, 0, s.cols - 1);
      r = clamp(r, 0, rows - 1);
      return s.start + Math.min(r * s.cols + c, s.count - 1);
    }
    if (c < 0 || c >= s.cols || r < 0 || r >= rows) return -1;
    const k = r * s.cols + c;
    return k < s.count ? s.start + k : -1;
  };

  return {
    count: total, contentHeight: Math.max(Math.ceil(y + (W < 768 ? 6 : 1.6) * rem + (o.foot ?? 0)), H), top, tileW: o.shelf ? tileW : (sections.at(-1)?.w ?? tileW), gap, pad, cols, headings, sections,
    labelW: Math.ceil(Math.max(...sections.map((s) => s.w), tileW, widest(W, rem))), // the same on every wall, or all text would be drawn again on each change
    rect,
    range(y0, y1) {
      const out: number[] = [];
      for (const s of sections) {
        const rows = Math.ceil(s.count / s.cols);
        const r0 = clamp(Math.floor((y0 - s.y + s.gap) / (s.h + s.cap + s.gap)), 0, rows);
        const r1 = clamp(Math.floor((y1 - s.y) / (s.h + s.cap + s.gap)), -1, rows - 1);
        for (let r = r0; r <= r1; r++) for (let c = 0; c < s.cols; c++) {
          const k = r * s.cols + c;
          if (k < s.count) out.push(s.start + k);
        }
      }
      return out;
    },
    hit(x, yy) {
      for (const s of sections) {
        const i = at(s, x, yy, false);
        if (i >= 0) return i;
      }
      return -1;
    },
    move(i, dir) {
      if (i < 0) return total ? 0 : -1;
      if (dir === "left") return Math.max(0, i - 1);
      if (dir === "right") return Math.min(total - 1, i + 1);
      const c = cell(i);
      if (!c) return i;
      const [s, k] = c;
      const next = k + (dir === "down" ? s.cols : -s.cols);
      const rows = Math.ceil(s.count / s.cols);
      const row = Math.floor(k / s.cols) + (dir === "down" ? 1 : -1);
      if (row >= 0 && row < rows) return s.start + Math.min(next, s.count - 1);
      const n = sections[sections.indexOf(s) + (dir === "down" ? 1 : -1)];
      if (!n || !n.count) return i;
      const r = rect(i);
      return at(n, r.x + r.w / 2, dir === "down" ? n.y : n.y + 1e6, true); // land straight below / above
    },
  };
}

const widest = (W: number, rem: number) => (W < 640 ? W - 2 * padOf(W, rem) : 27 * rem);

/** What the home page shows below the boxes, and how large everything is. */
export interface ShelfPlan {
  boxes: number;
  cols: number;
  w: number;
  h: number;
  gap: number;
  /** Where the boxes start. */
  y: number;
  /** Posters standing in each box. */
  fan: number;
  rows: ({ kind: "continue"; count: number; cols: number; w: number } | { kind: "recent"; count: number })[];
}

/**
 * Few libraries (one row of boxes): the row spans the page and films fill the
 * rest of the screen, what was left half watched and what is new. More than
 * that fill the screen by themselves.
 */
export function shelfPlan(o: { width: number; height: number; rem: number; safe?: number; boxes: number; watching: number; recent: number }): ShelfPlan {
  const { width: W, height: H, rem, boxes } = o;
  const phone = W < 640;
  const aw = W - 2 * padOf(W, rem);
  const top = topOf(W, rem, o.safe);
  const gap = Math.round((phone ? 0.9 : 1.6) * rem);
  const small = gapOf(W, rem);
  const high = H - top - 1.8 * rem;
  const wide = (aw - (boxes - 1) * gap) / boxes;
  if (phone ? boxes > 6 : wide < 17 * rem) {
    const b = boxGrid(boxes, aw, high, gap, rem, phone);
    const used = b.rows * b.h + (b.rows - 1) * gap;
    return { boxes, cols: b.cols, w: b.w, h: b.h, gap, y: top + Math.max(0, high - used) * 0.42, fan: boxes > 11 ? 3 : 5, rows: [] };
  }
  const cols = columnsFor(W, H, rem);
  const tileW = (aw - (cols - 1) * small) / cols;
  const poster = tileW * 1.5 + CAPTION * rem;
  const rows: ShelfPlan["rows"] = [];
  let used = 0;
  if (o.watching) {
    const n = phone ? 2 : leadCapacity(W, H, rem);
    const w = (aw - (n - 1) * small) / n;
    rows.push({ kind: "continue", count: Math.min(o.watching, n), cols: n, w });
    used += (ROW_GAP + HEADING) * rem + (w * 9) / 16;
  }
  let lines = o.recent ? 1 : 0;
  if (lines) used += (ROW_GAP + HEADING) * rem + poster;
  if (phone) {
    const w = (aw - gap) / 2;
    if (o.recent) rows.push({ kind: "recent", count: Math.min(o.recent, cols * 3) });
    return { boxes, cols: 2, w, h: w * BOX_RATIO, gap, y: top, fan: 3, rows };
  }
  // the boxes take what is left; a tall screen gets more new films instead of huge boxes
  const most = Math.min(wide * BOX_RATIO, 23 * rem);
  const more = () => {
    const left = high - used;
    const next = left - poster - small;
    return next > most * 0.8 || (left - most > 8 * rem && next > 9.6 * rem);
  };
  while (lines && more() && o.recent > lines * cols) {
    lines++;
    used += poster + small;
  }
  const h = clamp(high - used, 9.6 * rem, most);
  if (lines) rows.push({ kind: "recent", count: Math.min(o.recent, lines * cols) });
  return { boxes, cols: boxes, w: wide, h, gap, y: top + Math.max(0, high - used - h) * 0.42, fan: wide / h > 1.75 ? 7 : 5, rows };
}

/** Columns and size for `n` boxes: the largest that need no scrolling, or a scrolling page of small ones. */
function boxGrid(n: number, aw: number, high: number, gap: number, rem: number, phone: boolean) {
  const at = (cols: number, w: number) => ({ cols, rows: Math.ceil(n / cols), w, h: w * BOX_RATIO });
  if (phone) return at(2, (aw - gap) / 2);
  const least = 12 * rem;
  let best: ReturnType<typeof at> | null = null;
  for (let c = 1; c <= n; c++) {
    const rows = Math.ceil(n / c);
    const w = Math.min((aw - (c - 1) * gap) / c, (high - (rows - 1) * gap) / rows / BOX_RATIO, 27 * rem);
    if (w < least) continue;
    const holes = c * rows - n;
    if (!best || w > best.w + 1 || (w > best.w - 1 && holes < best.cols * best.rows - n)) best = at(c, w);
  }
  if (best) return best;
  const c = Math.max(2, Math.floor((aw + gap) / (15 * rem + gap)));
  return at(c, (aw - (c - 1) * gap) / c);
}
