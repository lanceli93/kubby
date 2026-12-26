import { filterLinear, type GL } from "./gl";
import { breakUnits, fitLine } from "./label-cache";
import { TIER_LOOKS } from "./tiers";

// The words inside the glass slab, rasterised once per item: ink, a near and a
// far halo (blurred copies of the rated parts), and the height inside each
// line (for the metallic face of SSS titles).

export interface PlateRun {
  text: string;
  /** Design px (1/16 rem). */
  size: number;
  weight: number;
  ink: number;
  /** How much this run glows. */
  glow: number;
  /** Space after it, design px. */
  gap?: number;
}

export interface PlateSpec {
  key: string;
  title: string;
  rows: PlateRun[][];
  tier: number;
  small?: boolean;
}

export interface Plate {
  tex: WebGLTexture;
  /** CSS px. */
  w: number;
  h: number;
  /** Height of the text block, for the dark foot behind it. */
  textH: number;
  /** Where the title sits, for the gleam. */
  titleX: number;
  titleW: number;
  tier: number;
}

interface Placed {
  text: string;
  x: number;
  y: number;
  size: number;
  weight: number;
  ink: number;
  glow: number;
  tracking: string;
}

function boxPass(a: Float32Array, b: Float32Array, w: number, h: number, r: number) {
  // horizontal box blur, transposed output
  const n = 1 / (2 * r + 1);
  for (let y = 0; y < h; y++) {
    const o = y * w;
    let s = 0;
    for (let x = 0; x <= r && x < w; x++) s += a[o + x];
    for (let x = 0; x < w; x++) {
      b[x * h + y] = s * n;
      const i = x + r + 1;
      const j = x - r;
      s += (i < w ? a[o + i] : 0) - (j >= 0 ? a[o + j] : 0);
    }
  }
}

function blur(src: Float32Array, w: number, h: number, sigma: number): Float32Array {
  let a: Float32Array = Float32Array.from(src);
  let b: Float32Array = new Float32Array(w * h);
  const r = Math.max(1, Math.round((Math.sqrt(4 * sigma * sigma + 1) - 1) / 2));
  for (let i = 0; i < 3; i++) {
    boxPass(a, b, w, h, r);
    [a, b] = [b, a];
    boxPass(a, b, h, w, r);
    [a, b] = [b, a];
  }
  return a;
}

export class PlateRenderer {
  private readonly canvas = document.createElement("canvas");
  private readonly x = this.canvas.getContext("2d", { willReadFrequently: true })!;
  private readonly cache = new Map<string, Plate>();

  constructor(
    private readonly gl: GL,
    private readonly keep = 80,
  ) {}

  has(key: string) {
    return this.cache.has(key);
  }

  get(spec: PlateSpec, w: number, dpr: number, rem: number, font: string): Plate {
    w = Math.round(w * dpr) / dpr;
    const key = `${spec.key}|${w}|${dpr}`;
    let p = this.cache.get(key);
    if (p) {
      this.cache.delete(key); // re-insert: map order is the LRU order
      this.cache.set(key, p);
      return p;
    }
    p = this.render(spec, w, dpr, rem / 16, font);
    this.cache.set(key, p);
    if (this.cache.size > this.keep) {
      const [k, old] = this.cache.entries().next().value!;
      this.gl.deleteTexture(old.tex);
      this.cache.delete(k);
    }
    return p;
  }

  private setFont(weight: number, size: number, font: string, tracking: string) {
    this.x.font = `${weight} ${size}px ${font}`;
    this.x.letterSpacing = tracking;
  }

  /** Lines of similar length; "Series: Subtitle" breaks after the colon. */
  private balanced(text: string, w: number, maxLines: number): string[] {
    const { x } = this;
    const wide = (s: string) => x.measureText(s.trimEnd()).width;
    const colon = text.split(/(?<=[:：]) */);
    if (colon.length === 2 && wide(text) > w) {
      const parts = colon.flatMap((q) => this.balanced(q, w, maxLines));
      if (parts.length <= maxLines) return parts;
    }
    const units = breakUnits(text);
    const flow = (mw: number) => {
      const out: string[] = [];
      let l = "";
      for (const u of units) {
        if (l && wide(l + u) > mw) {
          out.push(l.trimEnd());
          l = u.trimStart();
        } else l += u;
      }
      out.push(l.trimEnd());
      return out;
    };
    let best = flow(w);
    if (best.length === 1) return best;
    const n = best.length;
    for (let m = w - 3; m > w * 0.4; m -= 3) {
      const c = flow(m);
      if (c.length > n || c.some((l) => wide(l) > w)) break;
      best = c;
    }
    if (best.length > maxLines) best = [...best.slice(0, maxLines - 1), best.slice(maxLines - 1).join(" ")];
    return best.map((l) => fitLine(x, l, w));
  }

  private render(spec: PlateSpec, w: number, dpr: number, u: number, font: string): Plate {
    const { gl, x } = this;
    const look = TIER_LOOKS[spec.tier];
    const small = !!spec.small;
    const pad = (small ? 14 : 16) * u;
    x.setTransform(1, 0, 0, 1, 0, 0);
    let size = (small ? 12.6 : 18) * u;
    let lines: string[] = [];
    for (let k = 0; k < 5; k++, size *= 0.95) {
      this.setFont(660, size, font, "-0.005em");
      lines = this.balanced(spec.title, w - 2 * pad, 4);
      if (lines.length < 4) break;
    }
    const lh = size * 1.17;
    const rowH = (small ? 11.6 : 13.8) * u * 1.46;
    const gap = (small ? 3.4 : 6) * u;
    const foot = (small ? 9.5 : 14) * u;
    const textH = lines.length * lh + gap + spec.rows.length * rowH + foot;
    const top = (small ? 14 : 34) * u;
    const W = Math.round(w * dpr);
    const H = Math.round((textH + top) * dpr);
    const y0 = H / dpr - textH;

    const items: Placed[] = lines.map((text, k) => ({
      text, x: pad, y: y0 + k * lh + size * 0.92, size, weight: 660, ink: 1, glow: 1, tracking: "-0.005em",
    }));
    spec.rows.forEach((row, k) => {
      let rx = pad;
      const y = y0 + lines.length * lh + gap + k * rowH + (small ? 11.6 : 13.8) * u * 0.98;
      for (const r of row) {
        this.setFont(r.weight, r.size * u, font, "0px");
        const tw = x.measureText(r.text).width;
        if (rx + tw > w - pad * 0.6) break;
        items.push({ text: r.text, x: rx, y, size: r.size * u, weight: r.weight, ink: r.ink, glow: r.glow, tracking: "0px" });
        rx += tw + (r.gap ?? 0) * u;
      }
    });

    if (this.canvas.width < W || this.canvas.height < H) {
      this.canvas.width = Math.max(this.canvas.width, W);
      this.canvas.height = Math.max(this.canvas.height, H);
    }
    const pass = (field: "ink" | "glow", scale: number) => {
      const pw = Math.round(w * scale);
      const ph = Math.round((textH + top) * scale);
      x.setTransform(1, 0, 0, 1, 0, 0);
      x.clearRect(0, 0, pw, ph);
      x.setTransform(scale, 0, 0, scale, 0, 0);
      x.textBaseline = "alphabetic";
      x.textAlign = "left";
      x.fillStyle = "#fff";
      for (const q of items) {
        if (!q[field]) continue;
        this.setFont(q.weight, q.size, font, q.tracking);
        x.globalAlpha = q[field];
        x.fillText(q.text, q.x, q.y);
      }
      x.globalAlpha = 1;
      return { data: x.getImageData(0, 0, pw, ph).data, pw, ph };
    };

    const px = new Uint8Array(W * H * 4);
    const ink = pass("ink", dpr).data;
    for (let k = 0; k < W * H; k++) px[k * 4] = ink[k * 4 + 3];

    if (spec.tier) {
      // halos are soft: work them out at 1x and scale up, or a 2x screen pays four times over
      const gs = Math.min(dpr, 1.25);
      const { data, pw, ph } = pass("glow", gs);
      const src = new Float32Array(pw * ph);
      for (let k = 0; k < src.length; k++) src[k] = data[k * 4 + 3] / 255;
      const s = small ? 0.75 : 1;
      const near = blur(src, pw, ph, look.blur[0] * u * gs * s);
      const far = blur(src, pw, ph, look.blur[1] * u * gs * s);
      const kx = pw / W;
      const ky = ph / H;
      for (let y = 0; y < H; y++) {
        const fy = Math.min(Math.max((y + 0.5) * ky - 0.5, 0), ph - 1);
        const iy = Math.min(fy | 0, ph - 2 < 0 ? 0 : ph - 2);
        const ty = fy - iy;
        for (let xx = 0; xx < W; xx++) {
          const fx = Math.min(Math.max((xx + 0.5) * kx - 0.5, 0), pw - 1);
          const ix = Math.min(fx | 0, pw - 2);
          const tx = fx - ix;
          const i = iy * pw + ix;
          const j = ph > 1 ? i + pw : i;
          const at = (a: Float32Array) =>
            (a[i] * (1 - tx) + a[i + 1] * tx) * (1 - ty) + (a[j] * (1 - tx) + a[j + 1] * tx) * ty;
          const o = (y * W + xx) * 4;
          px[o + 1] = Math.min(255, Math.sqrt(at(near)) * 255 + 0.5);
          px[o + 2] = Math.min(255, Math.sqrt(at(far)) * 255 + 0.5);
        }
      }
    }
    for (const q of items) {
      const a = Math.max(0, Math.floor((q.y - q.size * 0.75) * dpr));
      const b = Math.min(H - 1, Math.ceil((q.y + q.size * 0.25) * dpr));
      for (let yy = a; yy <= b; yy++) {
        const v = Math.min(255, Math.max(0, (((yy + 0.5) / dpr - q.y + q.size * 0.72) / (q.size * 0.72)) * 255));
        for (let xx = 0; xx < W; xx++) px[(yy * W + xx) * 4 + 3] = v;
      }
    }
    this.setFont(660, size, font, "-0.005em");
    const titleW = Math.max(...lines.map((l) => x.measureText(l).width));

    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, px);
    filterLinear(gl, gl.TEXTURE_2D);
    return { tex, w: W / dpr, h: H / dpr, textH, titleX: pad, titleW, tier: spec.tier };
  }

  free() {
    for (const p of this.cache.values()) this.gl.deleteTexture(p.tex);
    this.cache.clear();
  }
}
