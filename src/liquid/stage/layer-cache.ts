import { filterMipped, mipLevels, type GL } from "./gl";
import type { ImageLoader } from "./image-loader";

export interface LayerEntry {
  key: string;
  layer: number;
  /** Pixels are on the GPU. */
  ready: boolean;
  failed: boolean;
  /** When it became ready (performance.now), for the fade over the blur. */
  since: number;
  used: number;
  job: number;
}

export interface LayerCacheOptions {
  width: number;
  height: number;
  layers: number;
  internalFormat?: number;
  focusY?: number;
}

/**
 * Pictures of one size class in a texture array, least recently used out.
 * Mips are made per layer by blitting: `generateMipmap` would rebuild the
 * whole array for every poster that arrives.
 */
export class LayerCache {
  readonly width: number;
  readonly height: number;
  readonly layers: number;
  private tex: WebGLTexture | null = null;
  private read: WebGLFramebuffer | null = null;
  private draw: WebGLFramebuffer | null = null;
  private readonly entries = new Map<string, LayerEntry>();
  private readonly slots: (LayerEntry | null)[];
  private readonly uploads: { e: LayerEntry; bmp: ImageBitmap }[] = [];
  private clock = 0;

  constructor(
    private readonly gl: GL,
    private readonly loader: ImageLoader,
    private readonly opt: LayerCacheOptions,
    private readonly onArrive: () => void,
  ) {
    this.width = opt.width;
    this.height = opt.height;
    this.layers = opt.layers;
    this.slots = new Array<LayerEntry | null>(opt.layers).fill(null);
  }

  get texture(): WebGLTexture {
    if (!this.tex) {
      const { gl } = this;
      this.tex = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.tex);
      gl.texStorage3D(gl.TEXTURE_2D_ARRAY, mipLevels(this.width, this.height), gl.SRGB8_ALPHA8, this.width, this.height, this.layers);
      filterMipped(gl, gl.TEXTURE_2D_ARRAY);
      const af = gl.getExtension("EXT_texture_filter_anisotropic");
      if (af) gl.texParameterf(gl.TEXTURE_2D_ARRAY, af.TEXTURE_MAX_ANISOTROPY_EXT, 4);
      this.read = gl.createFramebuffer();
      this.draw = gl.createFramebuffer();
    }
    return this.tex;
  }

  tick() {
    this.clock++;
  }

  peek(key: string): LayerEntry | undefined {
    return this.entries.get(key);
  }

  /** Get or start loading. Null when every layer is taken by something used this frame. */
  want(key: string, source: () => string | ImageBitmap, priority?: number): LayerEntry | null {
    let e = this.entries.get(key);
    if (e) {
      e.used = this.clock;
      if (priority !== undefined && !e.ready && !e.failed) this.loader.reprioritise(e.job, priority);
      return e;
    }
    const layer = this.takeSlot();
    if (layer < 0) return null;
    e = { key, layer, ready: false, failed: false, since: 0, used: this.clock, job: 0 };
    this.entries.set(key, e);
    this.slots[layer] = e;
    const entry = e;
    const src = source();
    if (typeof src !== "string") { // drawn here, nothing to load
      this.uploads.push({ e: entry, bmp: src });
      this.onArrive();
      return e;
    }
    e.job = this.loader.load({ url: src, w: this.width, h: this.height, focusY: this.opt.focusY }, priority ?? 1, (r) => {
      if (this.entries.get(key) !== entry) {
        r.bitmap?.close();
        return;
      }
      if (r.bitmap) this.uploads.push({ e: entry, bmp: r.bitmap });
      else entry.failed = true;
      this.onArrive();
    });
    return e;
  }

  private takeSlot(): number {
    let best = -1;
    let age = Infinity;
    for (let i = 0; i < this.slots.length; i++) {
      const s = this.slots[i];
      if (!s) return i;
      if (s.used < age && s.used < this.clock) {
        age = s.used;
        best = i;
      }
    }
    if (best >= 0) this.evict(this.slots[best]!);
    return best;
  }

  private evict(e: LayerEntry) {
    this.loader.cancel(e.job);
    this.entries.delete(e.key);
    this.slots[e.layer] = null;
    const i = this.uploads.findIndex((u) => u.e === e);
    if (i >= 0) this.uploads.splice(i, 1)[0].bmp.close();
  }

  get hasUploads() {
    return this.uploads.length > 0;
  }

  /** Uploads until `until` (performance.now), at least one. Returns true if anything changed. */
  flush(until: number): boolean {
    if (!this.uploads.length) return false;
    const { gl } = this;
    const tex = this.texture;
    do {
      const { e, bmp } = this.uploads.shift()!;
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
      gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, e.layer, this.width, this.height, 1, gl.RGBA, gl.UNSIGNED_BYTE, bmp);
      bmp.close();
      this.buildMips(tex, e.layer);
      e.ready = true;
      e.since = performance.now();
    } while (this.uploads.length && performance.now() < until);
    return true;
  }

  private buildMips(tex: WebGLTexture, layer: number) {
    const { gl } = this;
    let w = this.width;
    let h = this.height;
    const levels = mipLevels(w, h);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.read);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.draw);
    for (let l = 1; l < levels; l++) {
      const nw = Math.max(1, w >> 1);
      const nh = Math.max(1, h >> 1);
      gl.framebufferTextureLayer(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, tex, l - 1, layer);
      gl.framebufferTextureLayer(gl.DRAW_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, tex, l, layer);
      gl.blitFramebuffer(0, 0, w, h, 0, 0, nw, nh, gl.COLOR_BUFFER_BIT, gl.LINEAR);
      w = nw;
      h = nh;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  free() {
    for (const e of this.entries.values()) this.loader.cancel(e.job);
    for (const u of this.uploads) u.bmp.close();
    this.uploads.length = 0;
    this.entries.clear();
    this.slots.fill(null);
    if (this.tex) {
      this.gl.deleteTexture(this.tex);
      this.gl.deleteFramebuffer(this.read);
      this.gl.deleteFramebuffer(this.draw);
    }
    this.tex = null;
  }
}
