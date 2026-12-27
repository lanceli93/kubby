import { filterLinear, type GL } from "./gl";

export interface LabelSpec {
  /** First line, medium weight. Wraps onto `lines` lines. */
  title: string;
  sub?: string;
  /** Centre-aligned names (people, tiles without a poster) or left-aligned (landscape cards). */
  align: "center" | "left";
  lines: number;
  /** Width of the tile it sits on, CSS px. */
  width: number;
  /** Title of a large still. */
  big?: boolean;
  /** Under the tile: flush with its edges, `right` at the end of the second line. */
  below?: boolean;
  right?: string;
  /** On the front of a box of this height: name left, `right` at the end of the same line. */
  front?: number;
}

interface Slot {
  key: string;
  used: number;
}

/** Text that belongs to a tile and scrolls with it, one texture layer each. */
export class LabelCache {
  private tex: WebGLTexture | null = null;
  private readonly slots: (Slot | null)[];
  private readonly map = new Map<string, number>();
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private clock = 0;
  private pw = 0;
  private ph = 0;
  w = 0;
  h = 0;
  private dpr = 1;
  private rem = 16;
  private font = "sans-serif";

  constructor(
    private readonly gl: GL,
    private readonly layers = 160,
    private readonly heads = false,
  ) {
    this.slots = new Array<Slot | null>(layers).fill(null);
    this.canvas = document.createElement("canvas");
    this.ctx = this.canvas.getContext("2d", { willReadFrequently: true, alpha: false })!;
  }

  /** Size of a label in CSS px. Changing it (or the font) drops everything. */
  configure(w: number, h: number, dpr: number, rem: number, font: string) {
    const pw = Math.ceil(w * dpr);
    const ph = Math.ceil(h * dpr);
    if (pw === this.pw && ph === this.ph && dpr === this.dpr && font === this.font) return;
    this.free();
    this.pw = pw;
    this.ph = ph;
    this.w = pw / dpr;
    this.h = ph / dpr;
    this.dpr = dpr;
    this.rem = rem;
    this.font = font;
    this.canvas.width = pw;
    this.canvas.height = ph;
  }

  tick() {
    this.clock++;
  }

  get texture(): WebGLTexture {
    if (!this.tex) {
      const { gl } = this;
      this.tex = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.tex);
      gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.R8, Math.max(this.pw, 1), Math.max(this.ph, 1), this.layers);
      filterLinear(gl, gl.TEXTURE_2D_ARRAY);
    }
    return this.tex;
  }

  /** Layer holding this text, rasterised on first use. */
  want(spec: LabelSpec): number {
    const key = `${spec.align}|${spec.lines}|${Math.round(spec.width)}|${spec.title}|${spec.sub ?? ""}|${spec.right ?? ""}|${spec.big ? 1 : 0}${spec.below ? 1 : 0}${spec.front ? Math.round(spec.front) : ""}`;
    const hit = this.map.get(key);
    if (hit !== undefined) {
      this.slots[hit]!.used = this.clock;
      return hit;
    }
    let layer = this.slots.indexOf(null);
    if (layer < 0) {
      let age = Infinity;
      this.slots.forEach((s, i) => {
        if (s && s.used < age) {
          age = s.used;
          layer = i;
        }
      });
      this.map.delete(this.slots[layer]!.key);
    }
    this.slots[layer] = { key, used: this.clock };
    this.map.set(key, layer);
    this.draw(spec);
    const { gl } = this;
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.texture);
    gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, layer, this.pw, this.ph, 1, gl.RED, gl.UNSIGNED_BYTE, this.canvas);
    return layer;
  }

  private draw(spec: LabelSpec) {
    if (this.heads) {
      this.drawHeading(spec);
      return;
    }
    const { ctx: x, dpr, h, rem } = this;
    const w = Math.min(spec.width, this.w);
    const left = (this.w - w) / 2;
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.fillStyle = "#000";
    x.fillRect(0, 0, this.pw, this.ph);
    x.setTransform(dpr, 0, 0, dpr, 0, 0);
    x.textBaseline = "alphabetic";
    x.textAlign = spec.align;
    if (spec.front) {
      this.drawFront(spec, left, w);
      return;
    }
    const pad = (spec.below ? 0.1 : spec.big ? 1.1 : 0.62) * rem;
    const ax = left + (spec.align === "center" ? w / 2 : pad);
    let y = h - (spec.below ? 0.3 : spec.big ? 1.5 : 0.62) * rem;
    if (spec.right) {
      x.font = `640 ${0.78 * rem}px ${this.font}`;
      x.fillStyle = "rgb(205,205,205)";
      x.textAlign = "right";
      x.fillText(spec.right, left + w - pad, y);
      x.textAlign = spec.align;
    }
    if (spec.sub || spec.below) {
      x.font = `${spec.big ? 520 : 460} ${(spec.big ? 0.95 : spec.below ? 0.78 : 0.72) * rem}px ${this.font}`;
      x.fillStyle = "rgb(178,178,178)";
      if (spec.big) x.fillStyle = "rgb(215,215,215)";
      x.fillText(fitLine(x, spec.sub ?? "", w - 2 * pad - (spec.right ? 2 * rem : 0)), ax, y);
      y -= (spec.big ? 1.4 : 1.08) * rem;
    }
    const size = (spec.big ? Math.min(2.1, w / rem / 12) : w < 7.5 * rem ? 0.74 : spec.below ? 0.86 : 0.82) * rem;
    x.font = `${spec.big ? 700 : 590} ${size}px ${this.font}`;
    x.fillStyle = "#fff";
    const lines = wrapText(x, spec.title, w - 2 * pad, spec.lines);
    for (let i = lines.length - 1; i >= 0; i--) {
      x.fillText(lines[i], ax, y);
      y -= size * 1.22;
    }
  }

  private drawFront(spec: LabelSpec, left: number, w: number) {
    const { ctx: x, h, rem } = this;
    const size = Math.min(Math.max(w * 0.058, 1 * rem), 1.5 * rem);
    const pad = Math.max(size * 0.95, w * 0.05);
    const y = h - spec.front! / 2 + size * 0.35;
    x.font = `520 ${size * 0.82}px ${this.font}`;
    x.fillStyle = "rgb(186,186,186)";
    x.textAlign = "right";
    x.fillText(spec.right ?? "", left + w - pad, y);
    const taken = x.measureText(spec.right ?? "").width;
    x.font = `650 ${size}px ${this.font}`;
    x.fillStyle = "#fff";
    x.textAlign = "left";
    x.fillText(fitLine(x, spec.title, w - 2 * pad - taken - size * 0.6), left + pad, y);
  }

  /** Section titles: name, then a muted count on the same line. */
  private drawHeading(spec: LabelSpec) {
    const { ctx: x, dpr, w, h, rem } = this;
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.fillStyle = "#000";
    x.fillRect(0, 0, this.pw, this.ph);
    x.setTransform(dpr, 0, 0, dpr, 0, 0);
    x.textBaseline = "alphabetic";
    x.textAlign = "left";
    const y = h * 0.62;
    x.font = `660 ${1.3 * rem}px ${this.font}`;
    x.fillStyle = "#fff";
    const title = fitLine(x, spec.title, w * 0.74);
    x.fillText(title, 0, y);
    if (!spec.sub) return;
    const at = x.measureText(title).width + 0.8 * rem;
    x.font = `480 ${0.92 * rem}px ${this.font}`;
    x.fillStyle = "rgb(150,150,150)";
    x.fillText(fitLine(x, spec.sub, w - at), at, y);
  }

  free() {
    if (this.tex) this.gl.deleteTexture(this.tex);
    this.tex = null;
    this.map.clear();
    this.slots.fill(null);
  }
}

export function fitLine(x: CanvasRenderingContext2D, text: string, max: number): string {
  if (x.measureText(text).width <= max) return text;
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const m = (lo + hi + 1) >> 1;
    if (x.measureText(text.slice(0, m).trimEnd() + "…").width <= max) lo = m;
    else hi = m - 1;
  }
  return text.slice(0, lo).trimEnd() + "…";
}

/** Break at spaces for Latin text and between any two CJK characters. */
export function breakUnits(text: string): string[] {
  return text.match(/[\u2e80-\u9fff\uac00-\ud7af\uff00-\uffef][，。：！？、）》」』]?|[^\s\u2e80-\u9fff\uac00-\ud7af\uff00-\uffef]+\s*|\s+/g) ?? [text];
}

export function wrapText(x: CanvasRenderingContext2D, text: string, max: number, maxLines: number): string[] {
  const out: string[] = [];
  let line = "";
  for (const u of breakUnits(text)) {
    if (line && x.measureText((line + u).trimEnd()).width > max) {
      out.push(line.trimEnd());
      line = u.trimStart();
    } else line += u;
  }
  if (line.trim()) out.push(line.trimEnd());
  if (out.length > maxLines) {
    const rest = out.slice(maxLines - 1).join(" ");
    out.length = maxLines - 1;
    out.push(rest);
  }
  return out.map((l) => fitLine(x, l, max));
}
