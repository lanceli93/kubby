import type { ImageMeta } from "./images";
import { PAGE_H, PAGE_W, type ImageItem, type PageSpec, type TextItem } from "./layout";
import { clamp } from "./util";

export const PAPER = "#efe9dc";
const INK = "#17171a";
const FAMILY = 'KubbyBook, "Microsoft YaHei UI", "PingFang SC", "Noto Sans SC", "Hiragino Sans", sans-serif';

let fontJob: Promise<void> | null = null;
/** Archivo variable, under its own name so canvas text never depends on page CSS. */
export function loadBookFont(): Promise<void> {
  fontJob ??= (async () => {
    try {
      const f = new FontFace("KubbyBook", "url(/liquid/book/archivo.woff2)", { weight: "100 900", stretch: "62% 125%" });
      document.fonts.add(await f.load());
    } catch {
      /* system fonts still make a readable page */
    }
  })();
  return fontJob;
}

/**
 * Hue for cloth and coloured pages. Browns and oranges would vanish on a walnut
 * table, so those photos give their next strongest colour, or oxblood / moss.
 */
export function bindingHue(m: ImageMeta): number {
  if (m.sat < 0.05) return 0.6;
  if (m.hue < 0.04) return 0.975;
  if (m.hue > 0.17) return m.hue;
  return m.accent ?? (m.hue < 0.09 ? 0.975 : 0.24);
}

/** Muted cloth/paper colour taken from a photo. */
export function toneCss(m: ImageMeta, light: number, maxSat = 0.42): string {
  const s = m.sat < 0.05 ? 0.07 : clamp(m.sat * 0.9, 0.16, maxSat);
  return `hsl(${Math.round(bindingHue(m) * 360)} ${Math.round(s * 100)}% ${Math.round(light * 100)}%)`;
}

export function setFont(x: CanvasRenderingContext2D, weight: number, size: number, stretch: CanvasFontStretch = "normal", spacing = 0) {
  x.font = `${weight} ${size}px ${FAMILY}`;
  x.fontStretch = stretch;
  x.letterSpacing = `${spacing}px`;
}

function text(x: CanvasRenderingContext2D, t: TextItem, y = t.y): number {
  if (!t.lines.length) return y;
  let size = t.size;
  const fit = () => {
    const k = size / t.size;
    setFont(x, t.weight, size, t.stretch, (t.spacing ?? 0) * k);
    return Math.max(...t.lines.map((l) => x.measureText(l).width));
  };
  const w = fit();
  if (w > t.maxW) { size *= t.maxW / w; fit(); }
  x.textAlign = t.align ?? "left";
  x.globalAlpha = t.alpha ?? 1;
  const step = t.leading * (size / t.size);
  t.lines.forEach((l, i) => x.fillText(l, t.x, y + i * step));
  x.globalAlpha = 1;
  return y + t.lines.length * step;
}

let fibre: HTMLCanvasElement | null = null;
/** Uncoated stock: soft mottling with a few longer fibres. */
function paperGrain(x: CanvasRenderingContext2D, strength: number) {
  if (!fibre) {
    fibre = document.createElement("canvas");
    fibre.width = fibre.height = 256;
    const f = fibre.getContext("2d");
    if (!f) return;
    const d = f.createImageData(256, 256);
    for (let i = 0; i < d.data.length; i += 4) {
      const dark = Math.random() < 0.5;
      d.data[i] = d.data[i + 1] = d.data[i + 2] = dark ? 60 : 255;
      d.data[i + 3] = Math.random() * (dark ? 13 : 20);
    }
    f.putImageData(d, 0, 0);
    f.lineWidth = 0.8;
    for (let i = 0; i < 150; i++) {
      const a = Math.random() * 6.3;
      const px = Math.random() * 256;
      const py = Math.random() * 256;
      const r = 3 + Math.random() * 8;
      f.strokeStyle = i % 3 ? "rgba(90,82,70,.07)" : "rgba(255,255,255,.16)";
      f.beginPath();
      f.moveTo(px, py);
      f.quadraticCurveTo(px + Math.cos(a) * r, py + Math.sin(a) * r, px + Math.cos(a + 0.6) * r * 1.8, py + Math.sin(a + 0.6) * r * 1.8);
      f.stroke();
    }
  }
  x.globalAlpha = strength;
  x.fillStyle = x.createPattern(fibre, "repeat") ?? "transparent";
  x.fillRect(0, 0, PAGE_W, PAGE_H);
  x.globalAlpha = 1;
}

export type Drawable = HTMLImageElement | ImageBitmap;

function picture(x: CanvasRenderingContext2D, it: ImageItem, im: Drawable | null, avg: string) {
  if (!im) {
    x.fillStyle = avg;
    x.fillRect(it.x, it.y, it.w, it.h);
    return;
  }
  const W = "naturalWidth" in im ? im.naturalWidth : im.width;
  const H = "naturalHeight" in im ? im.naturalHeight : im.height;
  if (it.contain) {
    const s = Math.min(it.w / W, it.h / H);
    x.drawImage(im, it.x + (it.w - W * s) / 2, it.y + (it.h - H * s) / 2, W * s, H * s);
    return;
  }
  x.drawImage(im, it.sx * W, it.sy * H, it.sw * W, it.sh * H, it.x, it.y, it.w, it.h);
}

/** Draw one page. The canvas is already sized; coordinates are scaled to it. */
export function drawPage(x: CanvasRenderingContext2D, spec: PageSpec, metas: ImageMeta[], pick: (index: number) => Drawable | null) {
  const k = x.canvas.width / PAGE_W;
  x.setTransform(k, 0, 0, k, 0, 0);
  x.imageSmoothingEnabled = true;
  x.imageSmoothingQuality = "high";
  x.textBaseline = "alphabetic";
  const g = spec.ground;
  const light = g.kind === "paper";
  const bg = g.kind === "paper" ? PAPER : g.kind === "black" ? "#0b0b0d" : toneCss(metas[g.from], g.light);
  x.fillStyle = bg;
  x.fillRect(0, 0, PAGE_W, PAGE_H);
  if (g.kind !== "black") paperGrain(x, light ? 1 : 0.3);
  let flow = 0;
  spec.items.forEach((it, i) => {
    if (it.kind === "image") {
      const a = metas[it.index].avg;
      picture(x, it, pick(it.index), `rgb(${a[0]} ${a[1]} ${a[2]})`);
      return;
    }
    x.fillStyle = light ? INK : "rgba(255,255,255,.94)";
    // Title page: the second name line follows wherever the big name ended.
    const y = spec.rule && i === 1 ? flow - 10 : it.y;
    flow = text(x, it, y);
  });
  if (spec.rule) {
    x.fillStyle = toneCss(metas[0], 0.42);
    x.fillRect(spec.rule.x, spec.rule.y, 64, 8);
  }
  x.setTransform(1, 0, 0, 1, 0, 0);
}
