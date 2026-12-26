import { filterMipped, mipLevels, type GL } from "./gl";
import type { ImageLoader } from "./image-loader";

export interface Still {
  url: string;
  tex: WebGLTexture | null;
  aspect: number;
  luma: number;
  mean: [number, number, number];
  failed: boolean;
  /** When the pixels landed (performance.now). */
  since: number;
  used: number;
  bmp: ImageBitmap | null;
  job: number;
}

/** Full-screen stills: a handful, uploaded one per frame. */
export class StillCache {
  private readonly map = new Map<string, Still>();
  private readonly queue: Still[] = [];
  private clock = 0;

  constructor(
    private readonly gl: GL,
    private readonly loader: ImageLoader,
    private readonly maxW: () => number,
    private readonly onArrive: () => void,
    private readonly keep = 6,
  ) {}

  /** `priority` 0 = on screen now, 5 = prefetch. */
  want(url: string, priority = 0): Still {
    let s = this.map.get(url);
    if (!s) {
      s = { url, tex: null, aspect: 16 / 9, luma: 0.1, mean: [0.05, 0.05, 0.05], failed: false, since: 0, used: 0, bmp: null, job: 0 };
      this.map.set(url, s);
      const still = s;
      s.job = this.loader.load({ url, maxW: this.maxW() }, priority, (r) => {
        if (this.map.get(url) !== still) {
          r.bitmap?.close();
          return;
        }
        if (r.bitmap) {
          still.bmp = r.bitmap;
          still.aspect = r.bitmap.width / r.bitmap.height;
          still.luma = r.luma ?? 0.1;
          still.mean = r.mean ?? still.mean;
          this.queue.push(still);
        } else still.failed = true;
        this.onArrive();
      });
    } else if (!s.tex && !s.failed) this.loader.reprioritise(s.job, priority);
    s.used = ++this.clock;
    return s;
  }

  get hasUploads() {
    return this.queue.length > 0;
  }

  flush(): boolean {
    const s = this.queue.shift();
    if (!s?.bmp) return false;
    const { gl } = this;
    s.tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, s.tex);
    gl.texStorage2D(gl.TEXTURE_2D, mipLevels(s.bmp.width, s.bmp.height), gl.SRGB8_ALPHA8, s.bmp.width, s.bmp.height);
    filterMipped(gl, gl.TEXTURE_2D);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, s.bmp);
    gl.generateMipmap(gl.TEXTURE_2D);
    s.bmp.close();
    s.bmp = null;
    s.since = performance.now();
    this.trim();
    return true;
  }

  private trim() {
    const live = [...this.map.values()].filter((s) => s.tex || s.failed).sort((a, b) => a.used - b.used);
    while (live.length > this.keep) this.drop(live.shift()!);
  }

  private drop(s: Still) {
    this.loader.cancel(s.job);
    if (s.tex) this.gl.deleteTexture(s.tex);
    s.bmp?.close();
    this.map.delete(s.url);
  }

  free() {
    for (const s of [...this.map.values()]) this.drop(s);
    this.queue.length = 0;
  }
}
