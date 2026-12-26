import { resolveImageSrc } from "@/lib/image-utils";
import type { BookImage } from "./types";

export const THUMB_WIDTH = 320;

export interface ImageMeta {
  /** width / height; null when the picture could not be measured in time. */
  aspect: number | null;
  /** Likely subject position (0..1) and half its width; null when nothing convincing was found. */
  focus: { x: number; y: number; r: number } | null;
  /** Dominant hue/saturation, skin tones discounted. */
  hue: number;
  /** Strongest hue that is not brown or orange; null when there is hardly any. */
  accent: number | null;
  sat: number;
  /** Average colour, also the stand-in while nothing is loaded. */
  avg: [number, number, number];
  thumb: HTMLImageElement | null;
  broken: boolean;
}

const EMPTY: ImageMeta = { aspect: null, focus: null, hue: 0.63, accent: null, sat: 0.08, avg: [40, 40, 46], thumb: null, broken: false };

const isRemote = (path: string) => /^https?:\/\//.test(path);

function loadThumb(path: string): Promise<HTMLImageElement> {
  const img = new Image();
  if (isRemote(path)) img.crossOrigin = "anonymous";
  img.decoding = "async";
  img.src = resolveImageSrc(path, THUMB_WIDTH);
  return img.decode().then(() => img);
}

const clampRow = (y: number, h: number) => Math.min(h - 1, Math.max(0, y));

let probe: CanvasRenderingContext2D | null = null;

/**
 * No face detector ships in browsers, so estimate: find the densest patch of
 * skin-like pixels, favouring the upper half. Only trusted when the patch is
 * compact; wood, sand and orange light would otherwise pass as faces.
 */
function analyse(img: HTMLImageElement): Pick<ImageMeta, "focus" | "hue" | "accent" | "sat" | "avg"> {
  const w = 48;
  const h = Math.max(8, Math.min(96, Math.round((w * img.naturalHeight) / img.naturalWidth)));
  if (!probe) probe = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  if (!probe) return EMPTY;
  probe.canvas.width = w;
  probe.canvas.height = h;
  probe.drawImage(img, 0, 0, w, h);
  const d = probe.getImageData(0, 0, w, h).data;
  const n = w * h;
  const skin = new Float32Array(n);
  const bins = new Float32Array(24);
  let r = 0, g = 0, b = 0, skinSum = 0, chroma = 0;
  for (let i = 0; i < n; i++) {
    const R = d[i * 4], G = d[i * 4 + 1], B = d[i * 4 + 2];
    r += R; g += G; b += B;
    const y = 0.299 * R + 0.587 * G + 0.114 * B;
    const cb = 128 - 0.1687 * R - 0.3313 * G + 0.5 * B;
    const cr = 128 + 0.5 * R - 0.4187 * G - 0.0813 * B;
    const isSkin = y > 50 && cb > 77 && cb < 126 && cr > 134 && cr < 174;
    if (isSkin) { skin[i] = 1; skinSum++; }
    const mx = Math.max(R, G, B), mn = Math.min(R, G, B), c = mx - mn;
    if (c > 14) {
      let H = mx === R ? ((G - B) / c + 6) % 6 : mx === G ? (B - R) / c + 2 : (R - G) / c + 4;
      H /= 6;
      const weight = (c / 255) * (isSkin ? 0.15 : 1);
      bins[Math.floor(H * 24) % 24] += weight;
      chroma += weight;
    }
  }
  let hb = 0;
  let best = -1;
  for (let i = 0; i < 24; i++) {
    const v = bins[i] + 0.5 * (bins[(i + 1) % 24] + bins[(i + 23) % 24]);
    if (v > best) { best = v; hb = i; }
  }
  let accent: number | null = null;
  let second = best * 0.07;
  for (let i = 0; i < 24; i++) {
    if (i <= 3) continue;
    if (bins[i] > second) { second = bins[i]; accent = (i + 0.5) / 24; }
  }
  let focus: ImageMeta["focus"] = null;
  const cover = skinSum / n;
  if (cover > 0.015 && cover < 0.62) {
    const rad = Math.max(2, Math.round(Math.min(w, h) * 0.09));
    let top = 0;
    for (let y = rad; y < h - rad; y++)
      for (let x = rad; x < w - rad; x++) {
        let s = 0;
        for (let j = -rad; j <= rad; j++) for (let i = -rad; i <= rad; i++) s += skin[(y + j) * w + x + i];
        s *= 1 - 0.55 * (y / h);
        if (s > top) { top = s; focus = { x: (x + 0.5) / w, y: (y + 0.5) / h, r: 0 }; }
      }
    if (top / (2 * rad + 1) ** 2 < 0.4) focus = null;
    if (focus) {
      // Walk outwards until the columns stop being mostly skin.
      const cy = Math.round(focus.y * h - 0.5);
      const cx = Math.round(focus.x * w - 0.5);
      const dense = (x: number) => {
        let s = 0;
        for (let j = -rad; j <= rad; j++) s += skin[clampRow(cy + j, h) * w + x];
        return s / (2 * rad + 1) > 0.34;
      };
      let l = cx;
      let r = cx;
      while (l > 0 && (dense(l - 1) || (l > 1 && dense(l - 2)))) l--;
      while (r < w - 1 && (dense(r + 1) || (r < w - 2 && dense(r + 2)))) r++;
      focus.x = (l + r + 1) / 2 / w;
      focus.r = (r - l + 1) / 2 / w;
    }
  }
  return {
    focus,
    hue: (hb + 0.5) / 24,
    accent,
    sat: Math.min(1, (chroma / n) * 5),
    avg: [Math.round(r / n), Math.round(g / n), Math.round(b / n)],
  };
}

const cache = new Map<string, Promise<ImageMeta>>();
const settled = new Map<string, ImageMeta>();
/** Pictures that would not load; the layout leaves them out. */
export const failed = new Set<string>();

export function measure(image: BookImage): Promise<ImageMeta> {
  const hit = cache.get(image.path);
  if (hit) return hit;
  const p = loadThumb(image.path)
    .then((thumb): ImageMeta => ({
      ...analyse(thumb),
      aspect: thumb.naturalWidth / Math.max(1, thumb.naturalHeight),
      thumb,
      broken: false,
    }))
    .catch((): ImageMeta => {
      cache.delete(image.path);
      failed.add(image.path);
      return { ...EMPTY, broken: true };
    })
    .then((m) => {
      if (!m.broken) {
        settled.set(image.path, m);
        failed.delete(image.path);
      }
      return m;
    });
  cache.set(image.path, p);
  if (cache.size > 600) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) { cache.delete(oldest); settled.delete(oldest); }
  }
  return p;
}

/** What is known right now, without waiting. */
export const known = (image: BookImage): ImageMeta =>
  settled.get(image.path) ?? {
    ...EMPTY,
    aspect: image.width && image.height ? image.width / image.height : null,
  };

/**
 * Measure everything, a few at a time. Resolves early once `budget` ms have
 * passed: a picture that is still unknown is laid out uncropped instead.
 */
export async function measureAll(images: BookImage[], budget: number, alive: () => boolean): Promise<void> {
  let next = 0;
  const lane = async () => {
    while (next < images.length && alive()) await measure(images[next++]);
  };
  const all = Promise.all(Array.from({ length: Math.min(8, images.length) }, lane));
  await Promise.race([all, new Promise((r) => setTimeout(r, budget))]);
}

/** Decoded off the main thread, for the sharp pages. */
export async function loadBitmap(path: string, width: number, signal: AbortSignal): Promise<ImageBitmap> {
  const res = await fetch(resolveImageSrc(path, width), { signal });
  if (!res.ok) throw new Error(`image ${res.status}`);
  return createImageBitmap(await res.blob());
}
