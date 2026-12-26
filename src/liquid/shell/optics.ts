// CSS glass optics. Same lens profile, studio lights and tone curve as the
// WebGL stage (stage/shaders), evaluated once per corner radius on the CPU:
//  - a "light" tile: rim highlights + rim darkening, painted as a 9-slice
//    border-image, so any size of the same radius shares one small PNG;
//  - a displacement map for `backdrop-filter: url(#…)`, stitched from a 9-slice
//    tile per element size (Chromium only, everyone else keeps the frost).

export interface Lens {
  /** Corner radius in CSS px. */
  r: number;
  /** Bezel width and height in CSS px: how far in the edge is curved. */
  w: number;
  h: number;
  /** 0 = round bead, 1 = flat slab with a tight rolled edge. */
  e: number;
  /** 1 = full studio reflections, lower for large quiet panels. */
  gloss: number;
}

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const sst = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const toSrgb = (c: number) =>
  c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
const toLinear = (c: number) =>
  c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);

// Key light comes from the upper left.
const LX = -0.52;
const LY = -0.854;

function softbox(px: number, py: number, cx: number, cy: number, bx: number, by: number, s: number) {
  const qx = Math.abs(px - cx) - bx;
  const qy = Math.abs(py - cy) - by;
  const d = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0);
  return sst(s, -s, d);
}

/** Studio reflection for a unit reflection vector: [key, ceiling]. */
function studio(rx: number, ry: number, rz: number): [number, number] {
  const k = 1 + Math.max(rz, -0.6);
  const sx = rx / k;
  const sy = ry / k;
  const ux = 0.854 * sx - 0.52 * sy;
  const uy = 0.52 * sx + 0.854 * sy;
  let a = softbox(ux, uy, 0.04, -0.52, 0.27, 0.075, 0.035) * 11;
  a += softbox(ux, uy, 0, -0.86, 0.62, 0.05, 0.09) * 5;
  a += softbox(ux, uy, 0.05, 0.8, 0.34, 0.035, 0.07) * 3.6;
  a += softbox(sx, sy, -0.7, 0.04, 0.028, 0.42, 0.06) * 3.2;
  a += softbox(sx, sy, 0.8, -0.1, 0.02, 0.4, 0.07) * 1.6;
  return [a, sst(0.2, -1.1, sy) * 1.2];
}

interface Sample {
  d: number;
  gx: number;
  gy: number;
}

function roundBox(x: number, y: number, b: number, r: number): Sample {
  const sx = x < 0 ? -1 : 1;
  const sy = y < 0 ? -1 : 1;
  const qx = Math.abs(x) - b;
  const qy = Math.abs(y) - b;
  if (qx > 0 || qy > 0) {
    const mx = Math.max(qx, 0);
    const my = Math.max(qy, 0);
    const l = Math.max(Math.hypot(mx, my), 1e-4);
    return { d: l - r, gx: (sx * mx) / l, gy: (sy * my) / l };
  }
  return { d: Math.max(qx, qy) - r, gx: qx > qy ? sx : 0, gy: qx > qy ? 0 : sy };
}

/** Slope of the glass surface at distance -d from the edge, and its height. */
function profile(d: number, L: Lens): [number, number, number] {
  const x = clamp(-d / L.w, 0, 1);
  const u = Math.min(1 - x, 0.992);
  const s2 = u / Math.sqrt(1 - u * u);
  const s3 = (u * u) / Math.pow(1 - u * u * u, 0.6667);
  const slope = (L.h / L.w) * mix(s2, s3, L.e);
  const height = L.h * mix(Math.sqrt(1 - u * u), Math.pow(1 - u * u * u, 0.3333), L.e);
  return [slope, height, x];
}

export interface Tile {
  canvas: HTMLCanvasElement;
  /** Size of one corner in tile pixels. */
  slice: number;
}

function makeTile(L: Lens, scale: number, paint: (s: Sample, out: Uint8ClampedArray, i: number) => void): Tile {
  const slice = Math.ceil(Math.max(L.r, L.w) * scale);
  const n = slice * 2 + 2;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = n;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  const img = ctx.createImageData(n, n);
  const half = n / 2;
  const r = L.r;
  const b = half / scale - r;
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++)
      paint(roundBox((x + 0.5 - half) / scale, (y + 0.5 - half) / scale, b, r), img.data, (y * n + x) * 4);
  ctx.putImageData(img, 0, 0);
  return { canvas, slice };
}

// Canvases are kept on the CPU (willReadFrequently): reading a GPU canvas back
// for toDataURL stalls the page for hundreds of ms.
const tiles = new Map<string, unknown>();
function memo<T>(key: string, make: () => T): T {
  let v = tiles.get(key) as T | undefined;
  if (v === undefined) {
    if (tiles.size > 120) tiles.clear();
    v = make();
    tiles.set(key, v);
  }
  return v;
}

const lensKey = (L: Lens) => [L.r, L.w, L.h, L.e, L.gloss].map((v) => v.toFixed(1)).join("_");

export interface LightTile {
  url: string;
  slice: number;
  /** Corner size in CSS px (border-image-width). */
  size: number;
}

export function lightTile(L: Lens, dpr: number): LightTile {
  return memo(`l${lensKey(L)}@${dpr}`, () => {
    const t = makeTile(L, dpr, (s, out, i) => {
      const cov = clamp(0.5 - s.d * dpr, 0, 1);
      if (cov <= 0) return;
      // The specular line is thinner than a pixel: filter it across the edge.
      let li = 0;
      let cool = 0;
      const taps = s.d > -7 ? 4 : 1;
      for (let k = 0; k < taps; k++) {
        const d = Math.min(s.d + (taps > 1 ? ((k - 1.5) * 0.25) / dpr : 0), -0.02);
        const [m] = profile(d, L);
        const nl = Math.hypot(m, 1);
        const nz = 1 / nl;
        const nx = (s.gx * m) / nl;
        const ny = (s.gy * m) / nl;
        const [key, ceil] = studio(2 * nz * nx, 2 * nz * ny, 2 * nz * nz - 1);
        const fres = 0.04 + 0.96 * Math.pow(1 - nz, 4.2);
        const facing = s.gx * LX + s.gy * LY;
        let v = (key * 0.95 + ceil * 0.34 + 0.02) * fres;
        // Quiet panels keep the outline but lose the inner reflections.
        v = Math.min(v, 1.4) * L.gloss;
        v += sst(1.7, 0, -d) * (0.05 + 0.26 * Math.max(facing, 0) + 0.12 * Math.max(-facing, 0)) * mix(0.75, 1, L.gloss);
        li += v;
        cool += ceil * fres;
      }
      li /= taps;
      cool /= taps;
      const [m, , x] = profile(Math.min(s.d, -0.02), L);
      const nz = 1 / Math.hypot(m, 1);
      const away = Math.max(-(s.gx * LX + s.gy * LY), 0);
      // Light gathered on the far side, and the longer path through the rim.
      li += Math.pow(away, 2.5) * sst(1, 0.1, x) * sst(0, 0.12, x) * 0.024 * mix(0.35, 1, L.gloss);
      const dark = sst(0.15, 0.95, 1 - nz) * 0.34;
      const a = clamp(toSrgb(Math.min(li, 1)), 0, 1);
      const alpha = 1 - (1 - a) * (1 - dark);
      const tone = alpha > 0 ? a / alpha : 0;
      out[i] = 255 * tone * (0.985 - Math.min(cool, 0.03));
      out[i + 1] = 255 * tone * 0.975;
      out[i + 2] = 255 * tone;
      out[i + 3] = 255 * alpha * cov;
    });
    return { url: `url(${t.canvas.toDataURL()})`, slice: t.slice, size: t.slice / dpr };
  });
}

/** Offset of the refracted ray at distance d from the edge (points inward). */
function bend(d: number, L: Lens): number {
  const [m, hh] = profile(Math.min(d, -0.02), L);
  const nl = Math.hypot(m, 1);
  const nz = 1 / nl;
  const nr = m / nl;
  const eta = 1 / 1.46;
  const cosT = Math.sqrt(1 - eta * eta * (1 - nz * nz));
  const k = eta * nz - cosT;
  const thickness = hh + mix(L.w * 1.15, 26 * (L.h / 10), L.e);
  return ((k * nr) / Math.max(eta - k * nz, 0.25)) * thickness;
}

export interface LensMap {
  url: string;
  /** feDisplacementMap scale. */
  scale: number;
}

export function lensMap(L: Lens, w: number, h: number): LensMap {
  const res = w * h > 160_000 ? 1 : 2;
  const tile = memo(`m${lensKey(L)}@${res}`, () => {
    let max = 1;
    for (let d = 0; d < L.w; d += 0.5) max = Math.max(max, Math.abs(bend(-d, L)));
    const t = makeTile(L, res, (s, out, i) => {
      const o = s.d > 0 ? bend(0, L) : bend(s.d, L);
      out[i] = 127.5 + (127.5 * s.gx * o) / max;
      out[i + 1] = 127.5 + (127.5 * s.gy * o) / max;
      out[i + 2] = 128;
      out[i + 3] = 255;
    });
    return { ...t, max };
  });
  const W = Math.round(w * res);
  const H = Math.round(h * res);
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const x = c.getContext("2d", { willReadFrequently: true })!;
  x.imageSmoothingEnabled = false;
  const n = tile.canvas.width;
  const s = Math.min(tile.slice, W / 2, H / 2);
  const src = [0, tile.slice, n - s];
  const srcSize = [s, 1, s];
  const dx = [0, s, W - s];
  const dw = [s, W - 2 * s, s];
  const dy = [0, s, H - s];
  const dh = [s, H - 2 * s, s];
  for (let j = 0; j < 3; j++)
    for (let i = 0; i < 3; i++)
      if (dw[i] > 0 && dh[j] > 0)
        x.drawImage(tile.canvas, src[i], src[j], srcSize[i], srcSize[j], dx[i], dy[j], dw[i], dh[j]);
  return { url: c.toDataURL(), scale: tile.max * 2 };
}

/** Tone curve of frosted glass as feFunc table values (sRGB in, sRGB out). */
export function frostTable(lift: number, gain = 0.72, knee = 3.4): string {
  return Array.from({ length: 17 }, (_, i) => {
    const c = toLinear(i / 16);
    return toSrgb((c * gain) / (1 + c * knee) + lift).toFixed(4);
  }).join(" ");
}
