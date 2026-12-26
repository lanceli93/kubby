import type { ImageMeta } from "./images";
import type { BookLabels, BookPerson } from "./types";
import { clamp, seeded } from "./util";

/** Virtual page size; every coordinate below is in these units. */
export const PAGE_W = 1200;
export const PAGE_H = 1600;
const M = 110;

export interface ImageItem {
  kind: "image";
  index: number;
  x: number; y: number; w: number; h: number;
  /** Source crop, normalised. */
  sx: number; sy: number; sw: number; sh: number;
  /** Measured too late: draw whole inside the box instead of cropping. */
  contain?: boolean;
}

export interface TextItem {
  kind: "text";
  lines: string[];
  x: number; y: number;
  size: number;
  leading: number;
  weight: number;
  stretch?: CanvasFontStretch;
  spacing?: number;
  align?: CanvasTextAlign;
  alpha?: number;
  /** Shrinks to fit this width. */
  maxW: number;
}

export type Ground = { kind: "paper" } | { kind: "black" } | { kind: "tone"; from: number; light: number };

export interface PageSpec {
  ground: Ground;
  items: (ImageItem | TextItem)[];
  /** Small rule on the title page. */
  rule?: { x: number; y: number };
}

export interface BookLayout {
  pages: PageSpec[];
  /** image index -> spread it is printed on */
  spreadOf: number[];
}

type Shape = "P" | "S" | "L" | "U";
type Spread = [PageSpec, PageSpec];
interface Fact { big: string[]; small: string[] }

const paper = (...items: PageSpec["items"]): PageSpec => ({ ground: { kind: "paper" }, items });
const tone = (from: number, light: number, ...items: PageSpec["items"]): PageSpec => ({ ground: { kind: "tone", from, light }, items });

const shapeOf = (a: number | null): Shape => (a == null ? "U" : a < 0.93 ? "P" : a < 1.2 ? "S" : "L");

/** Cover-crop towards the subject; without one, keep the upper part. */
function crop(m: ImageMeta, W: number, H: number, gutter = false) {
  const a = m.aspect ?? W / H;
  const box = W / H;
  const sw = Math.min(1, box / a);
  const sh = Math.min(1, a / box);
  const fx = m.focus?.x ?? 0.5;
  const fy = m.focus?.y ?? 0.32;
  let sx = clamp(fx - sw / 2, 0, 1 - sw);
  // Without a located subject never move far from what the photographer framed.
  const sy = m.focus ? clamp(fy - sh * 0.36, 0, 1 - sh) : (1 - sh) * 0.2;
  if (gutter && m.focus && sw < 1) {
    // Slide the window so the subject sits well inside one of the two pages.
    const left = clamp(fx - sw * 0.27, 0, 1 - sw);
    const right = clamp(fx - sw * 0.73, 0, 1 - sw);
    const off = (s: number) => Math.abs((fx - s) / sw - 0.5);
    sx = off(left) > off(right) ? left : right;
  }
  return { sx, sy, sw, sh, loss: 1 - sw * sh };
}

function facts(p: BookPerson, l: BookLabels): Fact[] {
  const out: Fact[] = [];
  const year = p.birthYear ?? (p.birthDate ? Number(p.birthDate.slice(0, 4)) : null);
  if (year && year > 1000) {
    const y = String(year);
    out.push({ big: [y.slice(0, 2), y.slice(2)], small: [l.born, [l.birthDate, p.placeOfBirth].filter(Boolean).join("   ")].filter(Boolean) });
  }
  const seen = new Set<number>(year ? [year] : []);
  const works = [...(p.works ?? [])].filter((w) => w.title).sort((a, b) => (a.year ?? 9999) - (b.year ?? 9999));
  for (const w of works) {
    if (!w.year || seen.has(w.year)) continue;
    seen.add(w.year);
    const y = String(w.year);
    out.push({ big: [y.slice(0, 2), y.slice(2)], small: [l.work, w.title] });
  }
  return out;
}

export function layoutBook(person: BookPerson, metas: ImageMeta[], usable: number[], labels: BookLabels): BookLayout {
  const rnd = seeded(person.id + usable.length);
  const A = (i: number) => metas[i].aspect ?? 0.75;
  const full = (i: number): PageSpec => {
    const { sx, sy, sw, sh } = crop(metas[i], PAGE_W, PAGE_H);
    return { ground: { kind: "black" }, items: [{ kind: "image", index: i, x: 0, y: 0, w: PAGE_W, h: PAGE_H, sx, sy, sw, sh }] };
  };
  const canFill = (i: number) => {
    if (metas[i].aspect == null) return false;
    const c = crop(metas[i], PAGE_W, PAGE_H);
    return c.loss <= (metas[i].focus ? 0.24 : 0.17);
  };
  /** Whole picture, no crop, at most W x H, centred on (cx, cy). */
  const whole = (i: number, W: number, H: number, cx: number, cy: number): ImageItem => {
    if (metas[i].aspect == null)
      return { kind: "image", index: i, x: cx - W / 2, y: cy - H / 2, w: W, h: H, sx: 0, sy: 0, sw: 1, sh: 1, contain: true };
    const a = A(i);
    const w = Math.min(W, H * a);
    const h = w / a;
    return { kind: "image", index: i, x: cx - w / 2, y: cy - h / 2, w, h, sx: 0, sy: 0, sw: 1, sh: 1 };
  };
  const filled = (i: number, x: number, y: number, w: number, h: number): ImageItem => {
    if (metas[i].aspect == null) return whole(i, w, h, x + w / 2, y + h / 2);
    const { sx, sy, sw, sh } = crop(metas[i], w, h);
    return { kind: "image", index: i, x, y, w, h, sx, sy, sw, sh };
  };
  /** Best way to give one picture a page of its own. */
  const own = (i: number): PageSpec => {
    if (canFill(i)) return full(i);
    const a = A(i);
    if (a >= 0.93) return paper(whole(i, PAGE_W - M * 1.3, PAGE_H - M * 2, PAGE_W / 2, PAGE_H * 0.46));
    return paper(whole(i, PAGE_W - M * 2, PAGE_H - M * 2, PAGE_W / 2, PAGE_H * 0.485));
  };
  const swap = (s: Spread, on: boolean): Spread => (on ? [s[1], s[0]] : s);

  /** One picture across both pages, keeping the subject off the fold. */
  const across = (i: number, right: boolean): Spread => {
    const m = metas[i];
    const a = A(i);
    const SW = PAGE_W * 2;
    const put = (X: number, Y: number, W: number, H: number, c: { sx: number; sy: number; sw: number; sh: number }, ground: Ground): Spread => {
      const it = (dx: number): ImageItem => ({ kind: "image", index: i, x: X - dx, y: Y, w: W, h: H, sx: c.sx, sy: c.sy, sw: c.sw, sh: c.sh });
      return [{ ground, items: [it(0)] }, { ground, items: [it(PAGE_W)] }];
    };
    const wholeSrc = { sx: 0, sy: 0, sw: 1, sh: 1 };
    const clear = (X: number, W: number, c: { sx: number; sw: number }) => {
      const f = m.focus ? (m.focus.x - c.sx) / c.sw : 0.5;
      return Math.abs(X + f * W - PAGE_W);
    };
    // Hair and shoulders reach well past the skin that was found.
    const need = (W: number, sw: number) => (m.focus ? Math.max(260, (m.focus.r / sw) * W * 1.35 + 90) : 340);
    const bleed = crop(m, SW, PAGE_H, true);
    if (m.focus && bleed.loss < 0.27 && clear(0, SW, bleed) > need(SW, bleed.sw)) return put(0, 0, SW, PAGE_H, bleed, { kind: "black" });
    // Shorter than the page, running off one side only.
    const W = Math.min(1700, (PAGE_H - 2 * M - 60) * a);
    const H = W / a;
    const Y = (PAGE_H - H) * 0.46;
    const sides = right ? [SW - W, 0] : [0, SW - W];
    sides.sort((p, q) => clear(q, W, wholeSrc) - clear(p, W, wholeSrc));
    if (clear(sides[0], W, wholeSrc) > need(W, 1)) return put(sides[0], Y, W, H, wholeSrc, { kind: "paper" });
    return swap([paper(), own(i)], !right);
  };

  const factList = facts(person, labels);
  const factPage = (from: number, f: Fact, light: number): PageSpec =>
    tone(from, light,
      { kind: "text", lines: f.big, x: 90, y: 820, size: 420, leading: 350, weight: 850, stretch: "condensed", spacing: -14, maxW: PAGE_W - 180 },
      { kind: "text", lines: [f.small[0] ?? ""], x: 104, y: 1398, size: 24, leading: 32, weight: 400, alpha: 0.7, maxW: PAGE_W - 220 },
      { kind: "text", lines: f.small.slice(1), x: 104, y: 1444, size: 36, leading: 46, weight: 600, maxW: PAGE_W - 220 });

  /* ---- templates: how many pictures each takes, and when it applies ---- */
  interface Template {
    id: string;
    take: Shape[];
    weight: number;
    /** Extra condition on the chosen pictures. */
    when?: (ids: number[]) => boolean;
    make: (ids: number[], flip: boolean) => Spread;
  }
  let factAt = 0;
  let tint = 0;
  const lead = (i: number) => canFill(i);
  const small = (i: number, W: number, H: number, cx: number, cy: number) => paper(whole(i, W, H, cx, cy));
  const templates: Template[] = [
    { id: "words", take: ["P"], weight: 1.25, when: ([a]) => lead(a) && factAt < factList.length,
      make: ([a], flip) => swap([factPage(a, factList[factAt++], tint++ % 2 ? 0.17 : 0.31), full(a)], flip) },
    { id: "across", take: ["L"], weight: 1.5, make: ([a], flip) => across(a, !flip) },
    { id: "quiet", take: ["P"], weight: 0.8, make: ([a], flip) => swap([paper(), small(a, 820, 1130, PAGE_W / 2 + (flip ? -30 : 30), 745)], flip) },
    { id: "quietS", take: ["S"], weight: 1.1, make: ([a], flip) => swap([paper(), small(a, 960, 1130, PAGE_W / 2, 735)], flip) },
    { id: "quietU", take: ["U"], weight: 1, make: ([a], flip) => swap([paper(), small(a, 960, 1300, PAGE_W / 2, 780)], flip) },
    { id: "solo", take: ["P"], weight: 0.9, when: ([a]) => lead(a), make: ([a], flip) => swap([paper(), full(a)], flip) },
    { id: "duo", take: ["P", "P"], weight: 1.15, when: ([a]) => lead(a),
      make: ([a, b], flip) => swap([full(a), small(b, 780, 1130, PAGE_W / 2 + (flip ? -40 : 40), 740)], flip) },
    { id: "duoS", take: ["P", "S"], weight: 1.15, when: ([a]) => lead(a), make: ([a, b], flip) => swap([full(a), small(b, 940, 1130, PAGE_W / 2, 720)], flip) },
    { id: "duoL", take: ["P", "L"], weight: 1, when: ([a]) => lead(a), make: ([a, b], flip) => swap([full(a), small(b, 1000, 900, PAGE_W / 2, 700)], flip) },
    { id: "twin", take: ["P", "P"], weight: 0.85, when: ([a, b]) => lead(a) && lead(b), make: ([a, b]) => [full(a), full(b)] },
    { id: "stack", take: ["P", "L", "L"], weight: 1.35, when: ([a]) => lead(a),
      make: ([a, b, c], flip) => {
        const w = PAGE_W - 2 * M;
        const hb = Math.min(660, w / Math.max(1.3, A(b)));
        const hc = Math.min(660, w / Math.max(1.3, A(c)));
        const y = (PAGE_H - hb - hc - 36) / 2;
        return swap([full(a), paper(filled(b, M, y, w, hb), filled(c, M, y + hb + 36, w, hc))], flip);
      } },
    { id: "stagger", take: ["P", "P", "P"], weight: 1.3, when: ([a]) => lead(a),
      make: ([a, b, c], flip) => swap([full(a), paper(whole(b, 475, 700, M + 237, 560), whole(c, 475, 700, PAGE_W - M - 237, 990))], flip) },
    { id: "pair", take: ["L", "L"], weight: 0.9,
      make: ([a, b]) => [small(a, 1000, 760, PAGE_W / 2, 560), small(b, 1000, 760, PAGE_W / 2, 1010)] },
    { id: "sheet", take: ["P", "P", "P", "P", "P"], weight: 1.1, when: ([a]) => lead(a),
      make: ([a, ...r], flip) => {
        const w = 476;
        const h = 640;
        return swap([full(a), paper(...r.map((i, k) => filled(i, M + (k % 2) * (w + 28), 146 + Math.floor(k / 2) * (h + 28), w, h)))], flip);
      } },
  ];

  const n = usable.length;
  const density = n <= 5 ? 1 : n <= 16 ? 1.55 : n <= 45 ? 2.1 : 2.8;
  const queue = [...usable];
  const recent: string[] = [];
  const spreads: Spread[] = [];
  let placed = 0;
  let sinceFact = 9;
  while (queue.length) {
    const win = queue.slice(0, density < 2 ? 5 : 9);
    let best: { t: Template; ids: number[]; score: number } | null = null;
    for (const t of templates) {
      // Stay close to the order the user arranged: take the earliest matches.
      const ids: number[] = [];
      let reach = 0;
      for (const [slot, want] of t.take.entries()) {
        const at = win.findIndex((i, k) => {
          if (ids.includes(i) || shapeOf(metas[i].aspect) !== want) return false;
          if (slot === 0 && t.take.length > 1 && !lead(i) && want === "P") return false;
          reach = Math.max(reach, k);
          return true;
        });
        if (at < 0) break;
        ids.push(win[at]);
      }
      if (ids.length !== t.take.length || (t.when && !t.when(ids))) continue;
      const wanted = density * (spreads.length + 1) - placed;
      let score = t.weight - Math.abs(ids.length - clamp(wanted, 1, 5)) * 0.42 - Math.max(0, reach + 1 - ids.length) * 0.14 + rnd() * 0.34;
      if (!ids.includes(queue[0])) score -= 0.5;
      const ago = recent.indexOf(t.id);
      if (ago >= 0) score -= [1.5, 0.75, 0.35, 0.15][ago] ?? 0;
      if (t.id === "words" && sinceFact < 3) score -= 1.6;
      if (/^(quiet|solo)/.test(t.id) && recent.slice(0, 2).some((r) => /^(quiet|solo)/.test(r))) score -= 0.7;
      if (!spreads.length && t.id === "words") score += 1.2;
      if (!best || score > best.score) best = { t, ids, score };
    }
    // Only odd shapes nobody asked for are left: a page of their own.
    if (!best) {
      const i = queue[0];
      best = { t: { id: "own", take: [], weight: 0, make: ([a], flip) => swap([paper(), own(a)], flip) }, ids: [i], score: 0 };
    }
    const flip = best.t.id !== "words" && rnd() < 0.42;
    spreads.push(best.t.make(best.ids, flip));
    sinceFact = best.t.id === "words" ? 0 : sinceFact + 1;
    recent.unshift(best.t.id);
    recent.length = Math.min(recent.length, 4);
    placed += best.ids.length;
    for (const i of best.ids) queue.splice(queue.indexOf(i), 1);
  }

  /* ---- title and closing page ---- */
  const cjk = /[㐀-鿿぀-ヿ가-힯]/;
  const words = person.name.trim().split(/\s+/);
  const nameLines = words.length > 4 ? [words.slice(0, -1).join(" "), words[words.length - 1]] : words;
  const lineH = 230 * 0.95;
  const born = labels.birthDate ?? (person.birthYear ? String(person.birthYear) : null);
  const title = paper(
    { kind: "text", lines: nameLines, x: 120, y: 560, size: 230, leading: lineH, weight: 850, stretch: "expanded", spacing: cjk.test(person.name) ? 0 : -4.6, maxW: PAGE_W - 250 },
    { kind: "text", lines: person.altName ? [person.altName] : [], x: 126, y: 0, size: 44, leading: 50, weight: 500, maxW: PAGE_W - 250 },
    { kind: "text", lines: [born, person.placeOfBirth].filter((s): s is string => !!s), x: 126, y: 1360, size: 30, leading: 42, weight: 500, maxW: PAGE_W - 250 },
  );
  title.rule = { x: 126, y: 1290 };

  const first = usable[0] ?? 0;
  const works = [...(person.works ?? [])].filter((w) => w.title).sort((a, b) => (b.year ?? 0) - (a.year ?? 0)).slice(0, 18);
  const closing = tone(first, 0.13,
    { kind: "text", lines: [person.name], x: M, y: 220, size: 46, leading: 50, weight: 750, maxW: PAGE_W - 2 * M },
    { kind: "text", lines: [[labels.photos, labels.rating].filter(Boolean).join("   ")], x: M, y: 272, size: 26, leading: 32, weight: 400, alpha: 0.65, maxW: PAGE_W - 2 * M },
  );
  if (works.length) {
    closing.items.push({ kind: "text", lines: [labels.works], x: M, y: 420, size: 24, leading: 32, weight: 400, alpha: 0.65, maxW: 400 });
    works.forEach((w, i) => {
      closing.items.push(
        { kind: "text", lines: [w.title], x: M, y: 478 + i * 56, size: 28, leading: 34, weight: 550, maxW: PAGE_W - 2 * M - 130 },
        { kind: "text", lines: [w.year ? String(w.year) : ""], x: PAGE_W - M, y: 478 + i * 56, size: 28, leading: 34, weight: 400, alpha: 0.6, align: "right", maxW: 120 },
      );
    });
  }

  const pages = [title, ...spreads.flat(), closing];
  const spreadOf: number[] = [];
  spreads.forEach((s, k) => s.forEach((p) => p.items.forEach((it) => {
    if (it.kind === "image") spreadOf[it.index] = k + 1;
  })));
  return { pages, spreadOf };
}

/** Sheets of paper for a gallery of this size, before the real layout is known. */
export const estimateLeaves = (n: number) => Math.max(2, Math.round(n / (n <= 5 ? 1 : n <= 16 ? 1.45 : n <= 45 ? 2 : 2.6)) + 1);
