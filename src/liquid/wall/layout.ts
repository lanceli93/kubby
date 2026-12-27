import { BOX_RATIO } from "../stage/box";
import { clamp, type Rect } from "../stage/math";
import type { WallLayout } from "../stage/types";

export interface LayoutInput {
  width: number;
  height: number;
  rem: number;
  /** Notch, px. */
  safe?: number;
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
  /** Large stills between the posters, see `featureShape`. */
  features?: boolean;
  /** Two lines of text under every poster. */
  caption?: boolean;
  /** The library name has a row of its own (narrow screens). */
  bar?: boolean;
  /** The items are libraries: boxes, as large as fits on one screen. */
  boxes?: boolean;
}

const CAPTION = 2.55; // rem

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

/** The wall repeats: a large still with two rows of posters next to it, then a few plain rows. */
export interface FeatureShape {
  cols: number;
  /** Columns the still takes. */
  span: number;
  /** Films in a block with a still, the still included. */
  block: number;
  /** Films until the next still. */
  period: number;
}

export function featureShape(width: number, height: number, rem: number): FeatureShape {
  const cols = columnsFor(width, height, rem);
  if (width < 640) return { cols, span: cols, block: 1 + cols * 2, period: 1 + cols * 6 };
  const gap = Math.round(0.75 * rem);
  const w = (width - 2 * padOf(width, rem) - (cols - 1) * gap) / cols;
  const high = 2 * w * 1.5 + CAPTION * rem + gap;
  const span = clamp(Math.round((high * 1.6 + gap) / (w + gap)), 2, cols - 2);
  const block = 1 + (cols - span) * 2;
  return { cols, span, block, period: block + cols * 3 };
}

/** Size of the block that starts at film `start`, or 0 when it is not worth a still. */
export function featureBlock(start: number, count: number, f: FeatureShape): number {
  const left = count - start;
  return left >= (start ? f.block : 4) ? Math.min(left, f.block) : 0;
}

function columnsFor(width: number, height: number, rem: number): number {
  const gap = 0.75 * rem;
  const aw = width - 2 * padOf(width, rem);
  if (width < 640) return 3;
  // three full rows below the controls, like a shelf you can take in at a glance
  const h = (height - topOf(width, rem) - 1.6 * rem - 2 * gap) / 3;
  const w = clamp((h * 2) / 3, 6.4 * rem, 15 * rem);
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
  const small = Math.round((phone ? 0.5 : 0.75) * rem);
  const gap = o.boxes ? Math.round((phone ? 0.9 : 1.6) * rem) : small;
  const aw = W - 2 * pad;
  const cols = columnsFor(W, H, rem);
  const tileW = (aw - (cols - 1) * small) / cols;
  const sections: Section[] = [];
  const headings: number[] = [];
  let y = top;
  let start = 0;
  const lead = o.lead ?? 0;

  const capH = o.caption ? CAPTION * rem : 0;
  const grid = (n: number, c: number, w: number, h: number, x = pad, cap = 0) => {
    sections.push({ start, count: n, cols: c, x, y, w, h, cap });
    start += n;
    const rows = Math.ceil(n / c);
    y += rows * (h + cap) + Math.max(0, rows - 1) * gap;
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
  if (o.boxes) {
    const b = boxGrid(count, aw, H - top - 1.8 * rem, gap, rem, phone);
    const used = b.rows * b.h + (b.rows - 1) * gap;
    y += Math.max(0, H - top - 1.8 * rem - used) * 0.42;
    grid(count, b.cols, b.w, b.h, (W - b.cols * b.w - (b.cols - 1) * gap) / 2);
  } else if (o.features && count >= 4) {
    const f = featureShape(W, H, rem);
    const th = tileW * 1.5;
    for (let s = 0, i = 0; s < count; s += f.period, i++) {
      if (s) y += gap;
      const n = featureBlock(s, count, f);
      if (n && phone) {
        grid(1, 1, aw, (aw * 9) / 16);
        y += gap;
        grid(n - 1, cols, tileW, th, pad, capH);
      } else if (n) {
        const at = y;
        const high = 2 * th + capH + gap; // ends with the last row of posters
        const w = f.span * tileW + (f.span - 1) * gap;
        const right = i % 2 === 1; // they take turns
        grid(1, 1, w, high, right ? W - pad - w : pad);
        y = at;
        grid(n - 1, cols - f.span, tileW, th, right ? pad : pad + w + gap, capH);
        y = at + high + capH;
      }
      const rest = Math.min(count, s + f.period) - s - n;
      if (rest <= 0) continue;
      if (n) y += gap;
      grid(rest, cols, tileW, th, pad, capH);
    }
  } else if (o.wide) {
    const c = phone ? 1 : clamp(Math.round(cols * 0.42), 2, 6);
    const w = (aw - (c - 1) * gap) / c;
    grid(count, c, w, (w * 9) / 16);
  } else {
    // a handful of results: bigger tiles in the middle instead of a lonely row in the corner
    const few = !phone && !lead && !o.second && count > 0 && count <= cols;
    if (few) {
      const cap = tileW * (count > 6 ? 1.42 : 1.9);
      const w = Math.min((aw - (count - 1) * gap) / count, cap);
      const h = w * 1.5;
      const x = o.heading ? pad : (W - (count * w + (count - 1) * gap)) / 2;
      const free = H - y - h - 1.6 * rem;
      if (free > 0 && !o.heading) y += free * 0.42;
      grid(count, count, w, h, x, capH);
    } else grid(count, cols, tileW, tileW * 1.5, pad, capH);
  }
  if (o.second) {
    y += 1.4 * rem;
    headings.push(y);
    y += 2.6 * rem;
    grid(o.second, cols, tileW, tileW * 1.5, pad, capH);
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
    return { x: s.x + (k % s.cols) * (s.w + gap), y: s.y + Math.floor(k / s.cols) * (s.h + s.cap + gap), w: s.w, h: s.h };
  };
  const at = (s: Section, x: number, yy: number, clampIn: boolean): number => {
    let c = Math.floor((x - s.x + gap / 2) / (s.w + gap));
    let r = Math.floor((yy - s.y + gap / 2) / (s.h + s.cap + gap));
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
    count: total, contentHeight: Math.max(Math.ceil(y + (W < 768 ? 6 : 1.6) * rem), H), top, tileW: o.boxes ? tileW : (sections.at(-1)?.w ?? tileW), gap, pad, cols, headings, sections,
    labelW: Math.ceil(Math.max(...sections.map((s) => s.w), tileW, widest(W, H, rem, tileW, small))), // the same on every wall, or all text would be drawn again on each change
    rect,
    range(y0, y1) {
      const out: number[] = [];
      for (const s of sections) {
        const rows = Math.ceil(s.count / s.cols);
        const r0 = clamp(Math.floor((y0 - s.y + gap) / (s.h + s.cap + gap)), 0, rows);
        const r1 = clamp(Math.floor((y1 - s.y) / (s.h + s.cap + gap)), -1, rows - 1);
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
      if (o.features) return nearest(this, i, dir);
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

const widest = (W: number, H: number, rem: number, tileW: number, gap: number) => {
  const { span } = featureShape(W, H, rem);
  return Math.max(span * tileW + (span - 1) * gap, W < 640 ? 0 : 27 * rem);
};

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

/** Straight above or below, where tiles of different size stand side by side. */
function nearest(l: WallLayout, from: number, dir: "up" | "down"): number {
  const a = l.rect(from);
  const x = a.x + a.w / 2;
  const reach = 5 * l.tileW;
  let best = from;
  let off = Infinity;
  for (const i of l.range(a.y - reach, a.y + a.h + reach)) {
    const b = l.rect(i);
    const dy = dir === "down" ? b.y - (a.y + a.h) : a.y - (b.y + b.h);
    if (i === from || dy < -1) continue;
    const dx = Math.max(b.x - x, x - b.x - b.w, 0);
    const d = dy + dx * 2;
    if (d < off) [best, off] = [i, d];
  }
  return best;
}
