import { Target, beginProgram, finishPrograms, type GL, type Program } from "./gl";
import { ImageLoader } from "./image-loader";
import { LabelCache } from "./label-cache";
import { LayerCache } from "./layer-cache";
import { PlateRenderer } from "./plate";
import { StillCache } from "./still-cache";
import { CARD_FS } from "./shaders/card";
import { FULLSCREEN_VS } from "./shaders/common";
import { GLASS_FS, MAX_SHAPES, MAX_THUMBS } from "./shaders/glass";
import { BOX_FLOATS, BOX_FS, BOX_VS, MAX_CARDS } from "./shaders/box";
import { MAX_BEADS } from "./shaders/marks";
import { SCENE_FS } from "./shaders/scene";
import { TILE_FLOATS, TILE_FS, TILE_VS } from "./shaders/tiles";
import type { Rect } from "./math";
import { resolveImageSrc } from "@/lib/image-utils";
import { drawTypePoster, parsePoster } from "./type-poster";

type Vec2 = [number, number];
type Vec3 = [number, number, number];
type Vec4 = [number, number, number, number];

const BACKDROP: Vec3 = [0.0031, 0.0031, 0.0051]; // #0a0a0f, linear
const MAX_TILES = 512;
const NO_ENDS: Vec4 = [-1e5, 1e5, 0, 0];

/** Which array a tile's picture lives in. */
export const SRC_POSTER = 0;
export const SRC_LARGE = 1;
export const SRC_WIDE = 2;

export interface TileQuad {
  rect: Rect;
  layer: number;
  source: number;
  radius: number;
  /** Radians; posters fan out inside a box and straighten on their way to the wall. */
  rot: number;
  alpha: number;
  mode: 0 | 1 | 2; // tile, ambient glow, text only
  tier: number;
  angle: number;
  raised: number;
  blurLayer: number;
  sharp: number;
  progress: number;
  labelLayer: number;
  labelAlpha: number;
}

/** A library: posters standing in a case behind a frosted front. Drawn in one go, so the front really blurs what is behind it. */
export interface BoxQuad {
  rect: Rect;
  alpha: number;
  radius: number;
  /** Height of the frosted front. */
  front: number;
  /** 0 = only the front, the posters are flying on their own. */
  shown: number;
  /** Pointed at, 0..1. */
  lit: number;
  labelLayer: number;
  /** Back to front; centre relative to the box centre. */
  cards: { x: number; y: number; w: number; h: number; rot: number; layer: number; sharp: number }[];
}

export interface BoxLayers {
  /** Under the posters. */
  rest: BoxQuad[];
  /** Over them: the box they are leaving or going into. */
  top: BoxQuad[];
}

export interface Lamp {
  x: number;
  y: number;
  a: number;
}

export interface Veil {
  top: number;
  topStrength: number;
  bottom: number;
  bottomStrength: number;
}

export const NO_VEIL: Veil = { top: 1, topStrength: 0, bottom: 1, bottomStrength: 0 };

export interface SceneDraw {
  still: WebGLTexture | null;
  stillMix: number;
  aspect: number;
  posterLayer: number;
  floor: number;
  exposure: number;
  scrim: number;
  dim: number;
  /** 0 = shade from the left, 1 = from below, 2 = the same everywhere. */
  shade: number;
  text: WebGLTexture | null;
  textRect: Vec4;
  tint: Vec4;
  glow: Vec4;
}

export interface CardDraw {
  under: "wall" | number;
  over: number;
  centre: Vec2;
  half: Vec2;
  radius: number;
  progress: number;
  /** Plain cross-fade instead of a card. */
  fade: boolean;
  shift: number;
  alpha: number;
  faceLayer: number;
  faceSource: number;
  faceAspect: number;
}

/** Everything the glass pass needs for one frame; reused, never reallocated. */
export class GlassFrame {
  readonly S = new Float32Array(MAX_SHAPES * 4);
  readonly P = new Float32Array(MAX_SHAPES * 4);
  readonly M = new Float32Array(MAX_SHAPES * 3);
  n = 0;
  stretch: Vec3 = [1, 0, 1];
  readonly thumbs = new Float32Array(MAX_THUMBS * 4);
  readonly thumbKind = new Float32Array(MAX_THUMBS * 2);
  nThumbs = 0;
  info: Vec4 = [0, 0, 0, 1];
  infoAlpha = 0;
  sheen: Vec3 = [0, 0, 0];
  /** 0..1: how much of the slab is there; its shadow and rim follow. */
  solid = 1;
  /** Body 0 covers other glass instead of melting with it. */
  slabOnTop = false;
  // words and coating on the slab
  plate: WebGLTexture | null = null;
  plateRect: Vec4 = [0, 0, 1, 1];
  words: Vec4 = [0, 0, 0, 0];
  tint: Vec4 = [1, 1, 1, 0];
  glow: Vec2 = [0, 0];
  lamp: Vec4 = [0, 0, 0, 1];
  breath: Vec4 = [1, 1, 0, 1];
  // bookmark timeline
  slab: Vec4 = [0, 0, 1, 1];
  shotTex: WebGLTexture | null = null;
  shot: Vec4 = [0, 0, 1, 1];
  shotUV: Vec4 = [0, 0, 1, 1];
  shotAlpha = 0;
  shotLod = 0;
  tube: Vec4 = [0, -99, 1, 1];
  fill: Vec4 = [0, 0, 0, 0];
  liquid: Vec3 = [0.72, 0.76, 1];
  readonly beads = new Float32Array(MAX_BEADS * 4);
  readonly beadColors = new Float32Array(MAX_BEADS * 4);
  nBeads = 0;

  reset() {
    this.n = 0;
    this.nThumbs = 0;
    this.nBeads = 0;
  }

  /** x, y, half width, half height, radius, bevel width, bevel height, blend distance, profile, frost, group */
  body(x: number, y: number, hx: number, hy: number, r: number, w: number, h: number, k: number, e: number, frost: number, group = 0) {
    if (this.n >= MAX_SHAPES || hx < 0.6 || hy < 0.6) return;
    const i = this.n++;
    r = Math.min(r, hx, hy);
    w = Math.max(Math.min(w, Math.min(hx, hy)), 0.5);
    this.S.set([x, y, hx - r, hy - r], i * 4);
    this.P.set([r, w, h, k], i * 4);
    this.M.set([e, frost, group], i * 3);
  }

  thumb(x: number, y: number, hx: number, hy: number, alpha: number, kind: 0 | 1) {
    if (this.nThumbs >= MAX_THUMBS || alpha < 0.01 || hx < 1 || hy < 1) return;
    const i = this.nThumbs++;
    this.thumbs.set([x, y, hx, hy], i * 4);
    this.thumbKind.set([alpha, kind], i * 2);
  }
}

class Batch {
  protected readonly data: Float32Array;
  private readonly vao: WebGLVertexArrayObject;
  private readonly buf: WebGLBuffer;
  n = 0;

  constructor(
    protected readonly gl: GL,
    private readonly floats: number,
    protected readonly max: number,
  ) {
    this.data = new Float32Array(floats * max);
    this.vao = gl.createVertexArray()!;
    this.buf = gl.createBuffer()!;
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
    for (let i = 0; i < floats / 4; i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 4, gl.FLOAT, false, floats * 4, i * 16);
      gl.vertexAttribDivisor(i, 1);
    }
    gl.bindVertexArray(null);
  }

  protected upload() {
    this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.buf);
    this.gl.bufferSubData(this.gl.ARRAY_BUFFER, 0, this.data.subarray(0, this.n * this.floats));
  }

  draw() {
    if (!this.n) return;
    this.gl.bindVertexArray(this.vao);
    this.gl.drawArraysInstanced(this.gl.TRIANGLE_STRIP, 0, 4, this.n);
  }
}

class TileBatch extends Batch {
  constructor(gl: GL) {
    super(gl, TILE_FLOATS, MAX_TILES);
  }

  fill(quads: readonly TileQuad[], labels: LabelCache) {
    this.n = 0;
    const d = this.data;
    for (const q of quads) {
      if (q.alpha < 0.004 || this.n >= MAX_TILES) continue;
      let o = this.n++ * TILE_FLOATS;
      d[o++] = q.rect.x; d[o++] = q.rect.y; d[o++] = q.rect.w; d[o++] = q.rect.h;
      d[o++] = Math.max(q.layer, 0); d[o++] = q.radius; d[o++] = q.rot; d[o++] = q.alpha;
      d[o++] = q.mode; d[o++] = q.tier; d[o++] = q.angle; d[o++] = q.raised;
      d[o++] = q.source; d[o++] = q.blurLayer; d[o++] = q.layer < 0 ? 0 : q.sharp; d[o++] = q.progress;
      d[o++] = q.labelLayer; d[o++] = q.labelAlpha; d[o++] = labels.h; d[o++] = labels.w;
    }
    this.upload();
  }
}

class BoxBatch extends Batch {
  constructor(gl: GL) {
    super(gl, BOX_FLOATS, 96);
  }

  fill(list: readonly BoxQuad[], labels: LabelCache) {
    this.n = 0;
    const d = this.data;
    for (const q of list) {
      if (q.alpha < 0.004 || this.n >= this.max) continue;
      let o = this.n++ * BOX_FLOATS;
      const c = q.cards[0];
      d[o++] = q.rect.x; d[o++] = q.rect.y; d[o++] = q.rect.w; d[o++] = q.rect.h;
      d[o++] = q.alpha; d[o++] = q.radius; d[o++] = q.front; d[o++] = q.lit;
      d[o++] = q.labelLayer; d[o++] = labels.w; d[o++] = labels.h; d[o++] = q.cards.length;
      d[o++] = (c?.w ?? 0) / 2; d[o++] = (c?.h ?? 0) / 2; d[o++] = q.shown; d[o++] = 0;
      for (let i = 0; i < MAX_CARDS; i++) {
        const s = q.cards[i];
        d[o++] = s?.x ?? 0; d[o++] = s?.y ?? 0; d[o++] = s?.rot ?? 0;
        d[o++] = !s || s.layer < 0 ? -1 : s.layer + Math.min(s.sharp, 0.99);
      }
    }
    this.upload();
  }
}

export class Renderer {
  readonly gl: GL;
  readonly loader = new ImageLoader();
  /** Posters 2:3 and square covers. A domain has one or the other, so only one set is ever filled; the shaders do not know which. */
  private readonly faces: Record<"tall" | "square", { posters: LayerCache; large: LayerCache; blurs: LayerCache }>;
  square = false;
  readonly posterWidth: number;
  readonly wide: LayerCache;
  readonly labels: LabelCache;
  /** Wider text lines between sections. */
  readonly headings: LabelCache;
  readonly stills: StillCache;
  readonly plates: PlateRenderer;
  readonly programs: Promise<void>;
  width = 1;
  height = 1;
  dpr = 1;
  font = "sans-serif";

  private readonly wall: Target;
  private readonly mix: Target;
  private readonly scenes: [Target, Target];
  private readonly pTile: Program;
  private readonly pScene: Program;
  private readonly pCard: Program;
  private readonly pGlass: Program;
  private readonly pBox: Program;
  private readonly batch: TileBatch;
  private readonly boxes: BoxBatch;
  private readonly empty: WebGLVertexArrayObject;
  private readonly blank: WebGLTexture;

  constructor(
    readonly canvas: HTMLCanvasElement,
    gl: GL,
    opts: { posterWidth: number; onArrive: () => void },
  ) {
    this.gl = gl;
    const list = [
      beginProgram(gl, "tiles", TILE_VS, TILE_FS),
      beginProgram(gl, "scene", FULLSCREEN_VS, SCENE_FS),
      beginProgram(gl, "card", FULLSCREEN_VS, CARD_FS),
      beginProgram(gl, "glass", FULLSCREEN_VS, GLASS_FS),
      beginProgram(gl, "box", BOX_VS, BOX_FS),
    ];
    [this.pTile, this.pScene, this.pCard, this.pGlass, this.pBox] = list;
    this.programs = finishPrograms(gl, list);
    this.batch = new TileBatch(gl);
    this.boxes = new BoxBatch(gl);
    this.empty = gl.createVertexArray()!;
    this.blank = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.blank);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    this.wall = new Target(gl);
    this.mix = new Target(gl);
    this.scenes = [new Target(gl), new Target(gl)];
    const pw = (this.posterWidth = opts.posterWidth);
    const cache = (width: number, height: number, layers: number) => new LayerCache(gl, this.loader, { width, height, layers }, opts.onArrive);
    this.faces = {
      tall: { posters: cache(pw, pw * 1.5, 160), large: cache(640, 960, 5), blurs: cache(32, 48, 256) },
      square: { posters: cache(384, 384, 120), large: cache(1024, 1024, 4), blurs: cache(32, 32, 160) },
    };
    this.wide = new LayerCache(gl, this.loader, { width: 640, height: 360, layers: 64 }, opts.onArrive);
    this.labels = new LabelCache(gl);
    this.headings = new LabelCache(gl, 12, true);
    this.stills = new StillCache(gl, this.loader, () => Math.min(2560, Math.max(1280, canvas.width)), opts.onArrive);
    this.plates = new PlateRenderer(gl);
  }

  get posters() {
    return this.faces[this.square ? "square" : "tall"].posters;
  }
  get large() {
    return this.faces[this.square ? "square" : "tall"].large;
  }
  get blurs() {
    return this.faces[this.square ? "square" : "tall"].blurs;
  }
  /** Width / height of what is in them. */
  get faceAspect() {
    return this.square ? 1 : 2 / 3;
  }

  /** Another domain: its pictures have another shape. Those of the last one are given back at once. */
  setSquare(on: boolean) {
    if (on === this.square) return;
    for (const c of [this.posters, this.large, this.blurs]) c.free();
    this.square = on;
  }

  resize(w: number, h: number, dpr: number) {
    this.width = w;
    this.height = h;
    this.dpr = dpr;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
  }

  /** Two sizes only, so the server's resize cache is shared between devices. */
  stillUrl(path: string) {
    return resolveImageSrc(path, this.canvas.width > 2100 ? 2560 : 1920);
  }

  /** Poster texture at wall size, or `large` for the slab and the opening card. */
  poster(path: string, priority?: number, large = false) {
    const cache = large ? this.large : this.posters;
    return cache.want(path, () => {
      const p = parsePoster(path);
      if (p.kind === "type") return drawTypePoster(cache.width, cache.height, p.title, p.note, this.font);
      const small = cache.width <= 256;
      // a still is cropped to a third of its width, so ask for a wider one
      const w = p.kind === "still" ? (large ? 1920 : small ? 960 : 1280) : large ? (this.square ? 1024 : 640) : small ? 360 : 480;
      return resolveImageSrc(p.path, w);
    }, priority);
  }

  tick() {
    this.posters.tick();
    this.large.tick();
    this.wide.tick();
    this.blurs.tick();
    this.labels.tick();
    this.headings.tick();
  }

  get hasUploads() {
    return this.blurs.hasUploads || this.posters.hasUploads || this.large.hasUploads || this.wide.hasUploads || this.stills.hasUploads;
  }

  /** Move decoded pictures to the GPU within a time budget. Returns [tiles changed, a still landed]. */
  flushUploads(budgetMs: number): [boolean, boolean] {
    const until = performance.now() + budgetMs;
    let tiles = this.blurs.flush(until);
    for (const c of [this.large, this.wide, this.posters]) if (performance.now() < until || !tiles) tiles = c.flush(until) || tiles;
    return [tiles, this.stills.flush()];
  }

  private bind(unit: number, target: number, tex: WebGLTexture | null, loc: WebGLUniformLocation | null) {
    const { gl } = this;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(target, tex);
    gl.uniform1i(loc, unit);
  }

  private quads(items: readonly TileQuad[], lamp: Lamp, u: number, veil: Veil, labels = this.labels, fade: Vec4 | null = null) {
    const { gl, pTile: p } = this;
    this.batch.fill(items, labels);
    if (!this.batch.n) return;
    const A = gl.TEXTURE_2D_ARRAY;
    gl.useProgram(p.handle);
    this.bind(0, A, this.posters.texture, p.u.uPoster);
    this.bind(1, A, this.large.texture, p.u.uLarge);
    this.bind(2, A, this.wide.texture, p.u.uWide);
    this.bind(3, A, this.blurs.texture, p.u.uBlur);
    this.bind(4, A, labels.texture, p.u.uLabel);
    gl.uniform2f(p.u.uRes, this.width, this.height);
    gl.uniform1f(p.u.uHeight, this.height);
    gl.uniform1f(p.u.uDpr, this.dpr);
    gl.uniform4f(p.u.uLamp, lamp.x, lamp.y, lamp.a, u);
    gl.uniform4f(p.u.uEnds, ...(fade ?? NO_ENDS));
    gl.uniform4f(p.u.uVeil, veil.top, veil.topStrength, veil.bottom, veil.bottomStrength);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    this.batch.draw();
    gl.disable(gl.BLEND);
  }

  private cases(items: readonly BoxQuad[], lamp: Lamp, u: number, veil: Veil) {
    if (!items.length) return;
    const { gl, pBox: p } = this;
    this.boxes.fill(items, this.labels);
    const A = gl.TEXTURE_2D_ARRAY;
    gl.useProgram(p.handle);
    this.bind(0, A, this.posters.texture, p.u.uPoster);
    this.bind(1, A, this.labels.texture, p.u.uLabel);
    gl.uniform2f(p.u.uRes, this.width, this.height);
    gl.uniform2f(p.u.uDpr, this.dpr, this.posters.width);
    gl.uniform4f(p.u.uLamp, lamp.x, lamp.y, lamp.a, u);
    gl.uniform2f(p.u.uVeil, veil.top, veil.topStrength);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    this.boxes.draw();
    gl.disable(gl.BLEND);
  }

  private scissored(boxes: readonly Rect[], flip: boolean, draw: () => void) {
    const { gl, dpr } = this;
    gl.enable(gl.SCISSOR_TEST);
    for (const b of boxes) {
      const x = Math.max(0, Math.floor(b.x * dpr));
      const y = Math.max(0, Math.floor((flip ? this.height - b.y - b.h : b.y) * dpr));
      gl.scissor(x, y, Math.max(0, Math.ceil(b.w * dpr)), Math.max(0, Math.ceil(b.h * dpr)));
      draw();
    }
    gl.disable(gl.SCISSOR_TEST);
  }

  /**
   * The wall layer. With `boxes`, only those parts are redrawn and the mips
   * keep their last state (SSS breathing: far below what a blur would show).
   */
  drawWall(items: readonly TileQuad[], headings: readonly TileQuad[], lamp: Lamp, u: number, veil: Veil, cases: BoxLayers | null = null, boxes?: readonly Rect[]) {
    const { gl } = this;
    this.wall.bind(this.canvas.width, this.canvas.height);
    gl.clearColor(...BACKDROP, 1);
    const go = () => {
      gl.clear(gl.COLOR_BUFFER_BIT);
      if (headings.length) this.quads(headings, lamp, u, veil, this.headings); // below everything: a lifted poster covers them
      if (cases) this.cases(cases.rest, lamp, u, veil);
      this.quads(items, lamp, u, veil);
      if (cases) this.cases(cases.top, lamp, u, veil);
    };
    if (boxes) this.scissored(boxes, false, go);
    else {
      go();
      this.wall.mip();
    }
  }

  drawScene(slot: number, s: SceneDraw, items: readonly { quads: TileQuad[]; clip: Rect | null; fade: Vec4 | null }[], lamp: Lamp, u: number) {
    const { gl, pScene: p } = this;
    const t = this.scenes[slot];
    t.bind(this.canvas.width, this.canvas.height);
    gl.useProgram(p.handle);
    gl.bindVertexArray(this.empty);
    this.bind(0, gl.TEXTURE_2D, s.still ?? this.blank, p.u.uStill);
    this.bind(1, gl.TEXTURE_2D, s.text ?? this.blank, p.u.uText);
    this.bind(2, gl.TEXTURE_2D_ARRAY, this.posters.texture, p.u.uPoster);
    gl.uniform2f(p.u.uRes, this.width, this.height);
    gl.uniform1f(p.u.uDpr, this.dpr);
    gl.uniform4f(p.u.uK, s.floor, s.scrim, s.exposure, s.dim);
    gl.uniform4f(p.u.uFrom, s.still ? s.stillMix : 0, s.posterLayer, s.aspect, this.faceAspect);
    gl.uniform1f(p.u.uShade, s.shade);
    gl.uniform4f(p.u.uTextRect, ...s.textRect);
    gl.uniform4f(p.u.uTint, ...s.tint);
    gl.uniform4f(p.u.uGlow, ...s.glow);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    for (const g of items) {
      if (!g.quads.length) continue;
      const go = () => this.quads(g.quads, lamp, u, NO_VEIL, this.labels, g.fade);
      if (g.clip) this.scissored([g.clip], false, go);
      else go();
    }
    t.mip();
  }

  /** Something is travelling: compose it into the mix layer, which the glass then looks at. `covers` fly on top of that. */
  drawCard(c: CardDraw, covers: readonly TileQuad[] = [], u = 1) {
    const { gl, pCard: p } = this;
    this.mix.bind(this.canvas.width, this.canvas.height);
    gl.useProgram(p.handle);
    gl.bindVertexArray(this.empty);
    const under = c.under === "wall" ? this.wall : this.scenes[c.under];
    this.bind(0, gl.TEXTURE_2D, under.tex ?? this.blank, p.u.uUnder);
    this.bind(1, gl.TEXTURE_2D, this.scenes[c.over].tex ?? this.blank, p.u.uOver);
    this.bind(2, gl.TEXTURE_2D_ARRAY, this.posters.texture, p.u.uPoster);
    this.bind(3, gl.TEXTURE_2D_ARRAY, this.large.texture, p.u.uLarge);
    this.bind(4, gl.TEXTURE_2D_ARRAY, this.wide.texture, p.u.uWide);
    gl.uniform2f(p.u.uRes, this.width, this.height);
    gl.uniform1f(p.u.uDpr, this.dpr);
    gl.uniform4f(p.u.uRect, ...c.centre, ...c.half);
    gl.uniform4f(p.u.uCard, c.radius, c.progress, c.fade ? 1 : 0, c.shift);
    gl.uniform1f(p.u.uAlpha, c.alpha);
    gl.uniform3f(p.u.uFace, c.faceLayer, c.faceSource, c.faceAspect);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    if (covers.length) this.quads(covers, { x: 0, y: 0, a: 0 }, u, NO_VEIL);
    this.mix.mip();
  }

  drawGlass(f: GlassFrame, source: "wall" | "mix" | number, boxes?: readonly Rect[]) {
    const { gl, pGlass: p } = this;
    const u = p.u;
    const src = source === "wall" ? this.wall : source === "mix" ? this.mix : this.scenes[source];
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.useProgram(p.handle);
    gl.bindVertexArray(this.empty);
    this.bind(0, gl.TEXTURE_2D, src.tex ?? this.blank, u.uB);
    this.bind(1, gl.TEXTURE_2D, f.plate ?? this.blank, u.uPlate);
    this.bind(2, gl.TEXTURE_2D, f.shotTex ?? this.blank, u.uShotTex);
    gl.uniform2f(u.uRes, this.width, this.height);
    gl.uniform1f(u.uDpr, this.dpr);
    gl.uniform4fv(u.uS, f.S);
    gl.uniform4fv(u.uP, f.P);
    gl.uniform3fv(u.uM, f.M);
    gl.uniform1i(u.uN, f.n);
    gl.uniform3f(u.uStretch, ...f.stretch);
    gl.uniform4fv(u.uTh, f.thumbs);
    gl.uniform2fv(u.uThK, f.thumbKind);
    gl.uniform1i(u.uThumbs, f.nThumbs);
    gl.uniform4f(u.uInfo, ...f.info);
    gl.uniform1f(u.uInfoA, f.infoAlpha);
    gl.uniform3f(u.uSheen, ...f.sheen);
    gl.uniform1f(u.uSolid, f.solid);
    gl.uniform1i(u.uOnTop, f.slabOnTop ? 1 : 0);
    gl.uniform4f(u.uPlateRect, ...f.plateRect);
    gl.uniform4f(u.uWords, ...f.words);
    gl.uniform4f(u.uTint, ...f.tint);
    gl.uniform2f(u.uGlow, ...f.glow);
    gl.uniform4f(u.uLamp, ...f.lamp);
    gl.uniform4f(u.uBreath, ...f.breath);
    gl.uniform4f(u.uSlab, ...f.slab);
    gl.uniform4f(u.uShot, ...f.shot);
    gl.uniform4f(u.uShotUV, ...f.shotUV);
    gl.uniform2f(u.uShotA, f.shotTex ? f.shotAlpha : 0, f.shotLod);
    gl.uniform4f(u.uTube, ...f.tube);
    gl.uniform4f(u.uFill, ...f.fill);
    gl.uniform3f(u.uLiquid, ...f.liquid);
    gl.uniform4fv(u.uBead, f.beads);
    gl.uniform4fv(u.uBeadC, f.beadColors);
    gl.uniform1i(u.uBeads, f.nBeads);
    const go = () => gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    if (boxes) this.scissored(boxes, true, go);
    else go();
  }

  /** Compile paths and first-use driver work, off screen, before anything is visible. */
  warm(f: GlassFrame) {
    const { gl } = this;
    for (const c of [this.posters, this.blurs, this.large]) void c.texture; // allocate now, not on the first hover
    this.drawWall([], [], { x: 0, y: 0, a: 0 }, 1, NO_VEIL);
    this.drawCard({
      under: "wall", over: 0, centre: [9, 9], half: [9, 9], radius: 2, progress: 0.5, fade: false, shift: 0, alpha: 1,
      faceLayer: 0, faceSource: 0, faceAspect: 2 / 3,
    });
    f.reset();
    f.body(-300, -300, 40, 40, 40, 40, 20, 20, 0, 0);
    this.drawGlass(f, "mix");
    gl.clearColor(...BACKDROP, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }

  private primed = false;
  /**
   * While the shelf is at rest: allocate what a wall of films needs and draw one
   * tile, so that opening the first box does not have to wait for the driver.
   */
  prime() {
    if (this.primed) return;
    this.primed = true;
    void this.wide.texture;
    void this.headings.texture;
    const { gl } = this;
    this.mix.bind(this.canvas.width, this.canvas.height);
    const q: TileQuad = {
      rect: { x: 0, y: 0, w: 8, h: 8 }, layer: 0, source: SRC_LARGE, radius: 2, rot: 0, alpha: 1, mode: 0, tier: 5, angle: 0, raised: 0, blurLayer: 0, sharp: 1, progress: 0.5, labelLayer: 0, labelAlpha: 1,
    };
    this.quads([q, { ...q, mode: 1, source: SRC_POSTER }, { ...q, mode: 2 }, { ...q, source: SRC_WIDE }], { x: 0, y: 0, a: 1 }, 1, NO_VEIL);
    this.mix.mip();
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  /** Give back everything big; the context and programs stay. */
  release() {
    this.primed = false;
    for (const t of [this.wall, this.mix, ...this.scenes]) t.free();
    for (const c of [this.wide, ...Object.values(this.faces).flatMap((f) => [f.posters, f.large, f.blurs])]) c.free();
    this.labels.free();
    this.headings.free();
    this.stills.free();
    this.plates.free();
    this.loader.dispose();
    this.canvas.width = this.canvas.height = 1;
  }
}
