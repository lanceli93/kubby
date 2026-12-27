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
  /** One block per library instead of the main grid; `count` includes the feature. */
  groups?: readonly { count: number; feature: boolean }[];
  /** Two lines of text under every poster. */
  caption?: boolean;
}

/** Rows of posters in the block of one library. */
const GROUP_ROWS = 2;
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

/** Columns the big still of a block takes, and how many items the block holds. */
export function groupShape(width: number, height: number, rem: number, caption: boolean, feature: boolean): { span: number; capacity: number } {
  const cols = columnsFor(width, height, rem);
  if (!feature) return { span: 0, capacity: cols * GROUP_ROWS };
  if (width < 640) return { span: cols, capacity: 1 + cols * GROUP_ROWS };
  const gap = Math.round(0.75 * rem);
  const w = (width - 2 * padOf(width, rem) - (cols - 1) * gap) / cols;
  const high = GROUP_ROWS * (w * 1.5 + (caption ? CAPTION * rem : 0)) + (GROUP_ROWS - 1) * gap;
  const span = clamp(Math.round((high * 1.6 + gap) / (w + gap)), 2, cols - 2);
  return { span, capacity: 1 + (cols - span) * GROUP_ROWS };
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
export const topOf = (width: number, rem: number, safe = 0) => (width < 640 ? 6.95 : 5.15) * rem + (width < 640 ? safe : 0);

export function makeLayout(o: LayoutInput): WallGeometry {
  const { width: W, height: H, rem, count } = o;
  const pad = padOf(W, rem);
  const top = topOf(W, rem, o.safe);
  const phone = W < 640;
  const gap = Math.round((phone ? 0.5 : 0.75) * rem);
  const aw = W - 2 * pad;
  const cols = columnsFor(W, H, rem);
  const tileW = (aw - (cols - 1) * gap) / cols;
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
  if (o.groups) {
    o.groups.forEach((g, i) => {
      if (i || lead) y += (i ? 1.3 : 0.4) * rem;
      headings.push(y);
      y += 2.6 * rem;
      const { span } = groupShape(W, H, rem, !!o.caption, g.feature);
      const th = tileW * 1.5;
      if (!g.feature) grid(g.count, cols, tileW, th, pad, capH);
      else if (phone) {
        grid(1, 1, aw, (aw * 9) / 16);
        y += gap;
        if (g.count > 1) grid(g.count - 1, cols, tileW, th, pad, capH);
      } else {
        const at = y;
        const high = GROUP_ROWS * (th + capH) + (GROUP_ROWS - 1) * gap - capH; // ends with the last row of posters
        const w = span * tileW + (span - 1) * gap;
        const right = i % 2 === 1; // blocks take turns
        grid(1, 1, w, high, right ? W - pad - w : pad);
        y = at;
        if (g.count > 1) grid(g.count - 1, cols - span, tileW, th, right ? pad : pad + w + gap, capH);
        y = at + high + capH;
      }
    });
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
    count: total, contentHeight: Math.max(Math.ceil(y + (W < 768 ? 6 : 1.6) * rem), H), top, tileW: sections.at(-1)?.w ?? tileW, gap, pad, cols, headings, sections,
    labelW: Math.ceil(Math.max(...sections.map((s) => s.w), tileW)),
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
      if (o.groups) return nearest(rect, total, i, dir);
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

/** Straight above or below, for blocks that stand side by side. */
function nearest(rect: (i: number) => Rect, total: number, from: number, dir: "up" | "down"): number {
  const a = rect(from);
  const x = a.x + a.w / 2;
  let best = from;
  let off = Infinity;
  for (let i = 0; i < total; i++) {
    const b = rect(i);
    const dy = dir === "down" ? b.y - (a.y + a.h) : a.y - (b.y + b.h);
    if (i === from || dy < -1) continue;
    const dx = Math.max(b.x - x, x - b.x - b.w, 0);
    const d = dy + dx * 2;
    if (d < off) [best, off] = [i, d];
  }
  return best;
}
