import * as THREE from "three";
import { drawPage, type Drawable } from "./compose";
import { loadBitmap, type ImageMeta } from "./images";
import { PAGE_H, PAGE_W, type BookLayout, type PageSpec } from "./layout";
import type { BookImage } from "./types";

/** A fresh, never decoded copy of a thumbnail: as it came (lossy, drawn from YUV) or lossless (RGB). */
async function copyOf(thumb: HTMLImageElement | null, lossless: boolean): Promise<HTMLImageElement | null> {
  if (!thumb) return null;
  try {
    let blob: Blob | null;
    if (lossless) {
      const c = document.createElement("canvas");
      c.width = thumb.naturalWidth;
      c.height = thumb.naturalHeight;
      c.getContext("2d", { willReadFrequently: true })?.drawImage(thumb, 0, 0);
      blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/png"));
    } else blob = await (await fetch(thumb.src)).blob();
    if (!blob) return null;
    const url = URL.createObjectURL(blob);
    const img = new Image();
    await new Promise((ok, no) => {
      img.onload = ok;
      img.onerror = no;
      img.src = url;
    });
    URL.revokeObjectURL(url);
    return img;
  } catch {
    return null;
  }
}

/** The programs outlive the WebGL context, so once per page load is enough. */
let rehearsed = false;

/**
 * Chrome builds the GPU programs behind canvas text and scaled images the first
 * time they are used, which can take a quarter of a second. Print a throwaway
 * title page and photo page while nobody is waiting.
 */
export async function rehearsePrinting(r: THREE.WebGLRenderer, title: PageSpec, meta: ImageMeta, photo: Drawable | null) {
  if (rehearsed) return;
  rehearsed = true;
  const im = (x: number, y: number, w: number, h: number, from = 0, size = 1): PageSpec["items"][number] =>
    ({ kind: "image", index: 0, x, y, w, h, sx: from, sy: from, sw: size, sh: size });
  const note = (alpha?: number): PageSpec["items"][number] =>
    ({ kind: "text", lines: ["1988 · 出生"], x: 104, y: 1398, size: 24, leading: 32, weight: 400, alpha, maxW: 900 });
  const big: PageSpec["items"][number] =
    { kind: "text", lines: ["19", "88"], x: 90, y: 820, size: 420, leading: 350, weight: 850, stretch: "condensed", maxW: 1000 };
  // Huge type switches the whole page to another rendering mode, so pictures and
  // words are tried apart; pictures cropped and whole, enlarged and reduced, on
  // and off the pixel grid.
  const words: PageSpec = { ground: { kind: "tone", from: 0, light: 0.3 }, items: [big, note(0.7), note()] };
  const bleed: PageSpec = { ground: { kind: "black" }, items: [im(0, 0, PAGE_W, PAGE_H, 0.2, 0.5)] };
  const whole: PageSpec = { ground: { kind: "black" }, items: [im(0, 0, PAGE_W, PAGE_H)] };
  const small: PageSpec = { ground: { kind: "paper" }, items: [im(110, 160, 470, 640, 0.1, 0.8), im(110, 840, 470, 640, 0.4, 0.25), im(610.5, 160.3, 211.7, 283.1), im(610.5, 900, 480.3, 640.2)] };
  for (const w of [432, 1440]) {
    const x = board(w);
    // Lossy thumbnails, lossless ones and full bitmaps each take their own path too.
    const jobs: [PageSpec, Drawable | null][] = [[title, null], [words, null]];
    for (const spec of [bleed, whole, small]) jobs.push([spec, await copyOf(meta.thumb, false)], [spec, await copyOf(meta.thumb, true)], [spec, photo]);
    for (const [spec, source] of jobs) {
      const tex = new THREE.CanvasTexture(x.canvas);
      tex.colorSpace = THREE.NoColorSpace;
      drawPage(x, spec, [meta], () => source);
      r.initTexture(tex);
      tex.dispose();
    }
    x.canvas.width = 0;
  }
}

interface Slot {
  page: number;
  tex: THREE.CanvasTexture;
  used: number;
}

function board(w: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = Math.round((w * PAGE_H) / PAGE_W);
  const x = c.getContext("2d");
  if (!x) throw new Error("2d canvas unavailable");
  return x;
}

/**
 * Printed pages as textures, in two sizes. Small ones are composed on demand
 * from the thumbnails already in memory, so a page is never blank; sharp ones
 * are prepared around the open spread. Both live in fixed pools.
 */
export class PageStore {
  private low = new Map<number, Slot>();
  private high = new Map<number, Slot>();
  private lowBoard: CanvasRenderingContext2D;
  private highBoard: CanvasRenderingContext2D;
  private bitmaps = new Map<number, { job: Promise<ImageBitmap | null>; width: number; ctl: AbortController; bmp?: ImageBitmap }>();
  private wanted: number[] = [];
  private ready: { page: number }[] = [];
  private busy = new Set<number>();
  private clock = 0;
  private dead = false;
  layout: BookLayout | null = null;
  metas: ImageMeta[] = [];

  constructor(
    private r: THREE.WebGLRenderer,
    private images: BookImage[],
    private opts: { lowWidth: number; highWidth: number; lowMax: number; highMax: number },
    private changed: () => void,
  ) {
    this.lowBoard = board(opts.lowWidth);
    this.highBoard = board(opts.highWidth);
  }

  get count() {
    return this.layout?.pages.length ?? 0;
  }

  /** Best texture there is for a page. Never null for a page that exists. */
  get(page: number): THREE.Texture | null {
    const spec = this.layout?.pages[page];
    if (!spec) return null;
    const sharp = this.high.get(page);
    if (sharp) { sharp.used = ++this.clock; return sharp.tex; }
    let s = this.low.get(page);
    if (!s) s = this.print(page, spec, this.low, this.lowBoard, this.opts.lowMax, (i) => this.metas[i].thumb);
    s.used = ++this.clock;
    return s.tex;
  }

  /** The sharp pages to have around, most important first. */
  want(pages: number[]) {
    this.wanted = pages.filter((p) => p >= 0 && p < this.count).slice(0, this.opts.highMax);
    const keep = new Set<number>();
    for (const p of this.wanted) for (const i of this.imagesOn(p)) keep.add(i);
    for (const [i, b] of this.bitmaps) if (!keep.has(i)) this.drop(i, b);
    this.ready = this.ready.filter((r) => this.wanted.includes(r.page));
    this.pump();
  }

  /** Thumbnails around the open spread, so flicking ahead has no first-time cost. */
  warm(pages: number[]): boolean {
    for (const p of pages) {
      if (p < 0 || p >= this.count || this.low.has(p) || this.high.has(p)) continue;
      this.get(p);
      return true;
    }
    return false;
  }

  /** Upload at most one sharp page; call once per frame. */
  flush(): boolean {
    const job = this.ready.shift();
    if (!job || !this.layout) return false;
    const spec = this.layout.pages[job.page];
    this.busy.delete(job.page);
    this.print(job.page, spec, this.high, this.highBoard, this.opts.highMax, (i) => this.bitmaps.get(i)?.bmp ?? this.metas[i].thumb);
    this.pump();
    return true;
  }

  get pending() {
    return this.ready.length > 0;
  }

  /** A thumbnail arrived after its page had already been printed. */
  refresh(index: number) {
    for (const [page, s] of this.low) {
      if (!this.imagesOn(page).includes(index)) continue;
      s.tex.dispose();
      this.low.delete(page);
    }
    this.changed();
  }

  bytes() {
    const mb = (w: number) => (((w * w * 4) / 3) * 4 * 1.33) / 1048576;
    return { low: this.low.size, high: this.high.size, mb: Math.round(this.low.size * mb(this.opts.lowWidth) + this.high.size * mb(this.opts.highWidth)) };
  }

  /** Free the pages but keep the store usable. */
  clear() {
    for (const m of [this.low, this.high]) {
      for (const s of m.values()) s.tex.dispose();
      m.clear();
    }
    for (const [i, b] of this.bitmaps) this.drop(i, b);
    this.wanted = [];
    this.ready = [];
    this.busy.clear();
  }

  dispose() {
    this.dead = true;
    this.clear();
    this.lowBoard.canvas.width = this.highBoard.canvas.width = 0;
  }

  private imagesOn(page: number) {
    const out: number[] = [];
    for (const it of this.layout?.pages[page]?.items ?? []) if (it.kind === "image") out.push(it.index);
    return out;
  }

  private drop(i: number, b: { ctl: AbortController; bmp?: ImageBitmap }) {
    b.ctl.abort();
    b.bmp?.close();
    this.bitmaps.delete(i);
  }

  private widthFor(index: number, spec: PageSpec) {
    let w = 0;
    for (const it of spec.items) if (it.kind === "image" && it.index === index) w = Math.max(w, it.w / it.sw);
    const px = (w / PAGE_W) * this.opts.highWidth;
    return px > 1900 ? 2560 : px > 1100 ? 1600 : px > 700 ? 960 : 640;
  }

  private pump() {
    if (this.dead || !this.layout) return;
    for (const page of this.wanted) {
      if (this.busy.size >= 3) return;
      if (this.high.has(page) || this.busy.has(page)) continue;
      const spec = this.layout.pages[page];
      this.busy.add(page);
      void Promise.all(this.imagesOn(page).map((i) => this.bitmap(i, this.widthFor(i, spec)))).then(() => {
        if (this.dead) return;
        if (!this.wanted.includes(page)) { this.busy.delete(page); this.pump(); return; }
        this.ready.push({ page });
        this.ready.sort((a, b) => this.wanted.indexOf(a.page) - this.wanted.indexOf(b.page));
        this.changed();
      });
    }
  }

  private bitmap(i: number, width: number): Promise<ImageBitmap | null> {
    const hit = this.bitmaps.get(i);
    if (hit && hit.width >= width) return hit.job;
    if (hit) this.drop(i, hit);
    const ctl = new AbortController();
    const entry: { job: Promise<ImageBitmap | null>; width: number; ctl: AbortController; bmp?: ImageBitmap } = { job: Promise.resolve(null), width, ctl };
    entry.job = loadBitmap(this.images[i].path, width, ctl.signal)
      .then((bmp) => {
        if (this.dead || ctl.signal.aborted) { bmp.close(); return null; }
        entry.bmp = bmp;
        return bmp;
      })
      .catch(() => null);
    this.bitmaps.set(i, entry);
    return entry.job;
  }

  private print(page: number, spec: PageSpec, pool: Map<number, Slot>, x: CanvasRenderingContext2D, max: number, pick: (i: number) => Drawable | null): Slot {
    let slot: Slot | undefined;
    if (pool.size >= max) {
      let oldest: Slot | null = null;
      for (const s of pool.values()) {
        if (this.wanted.includes(s.page) && pool === this.high) continue;
        if (!oldest || s.used < oldest.used) oldest = s;
      }
      if (oldest) { pool.delete(oldest.page); slot = oldest; }
    }
    if (!slot) {
      const tex = new THREE.CanvasTexture(x.canvas);
      // Plain RGBA on purpose: copying a canvas into an sRGB texture takes ~35 ms
      // in Chrome, this ~1.5 ms. The page shader does the conversion.
      tex.colorSpace = THREE.NoColorSpace;
      tex.anisotropy = 8;
      slot = { page, tex, used: 0 };
    }
    drawPage(x, spec, this.metas, pick);
    slot.page = page;
    slot.used = ++this.clock;
    slot.tex.needsUpdate = true;
    this.r.initTexture(slot.tex);
    pool.set(page, slot);
    return slot;
  }
}
