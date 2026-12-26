// Fetches, decodes and scales pictures off the main thread. Tiles are cropped
// to the exact layer size of their texture array ("cover"); stills keep their
// own size, capped at maxW.

export interface ImageJob {
  id: number;
  url: string;
  /** Exact output size with a centre crop. Without it the picture keeps its aspect. */
  w?: number;
  h?: number;
  maxW?: number;
  /** Where to crop vertically when the source is too tall: 0 top, .5 centre. */
  focusY?: number;
}

export interface ImageResult {
  id: number;
  bitmap?: ImageBitmap;
  /** Mean luminance (linear), used to set exposure under text. */
  luma?: number;
  /** Mean colour, linear rgb. */
  mean?: [number, number, number];
}

const abort = new Map<number, AbortController>();
const OPTS: ImageBitmapOptions = { premultiplyAlpha: "none", colorSpaceConversion: "none" };

async function run(job: ImageJob): Promise<ImageResult> {
  const ctl = new AbortController();
  abort.set(job.id, ctl);
  try {
    const res = await fetch(job.url, { signal: ctl.signal, credentials: "same-origin" });
    if (!res.ok) throw new Error(String(res.status));
    const src = await createImageBitmap(await res.blob(), OPTS);
    let out = src;
    if (job.w && job.h) {
      if (src.width !== job.w || src.height !== job.h) {
        const s = Math.min(src.width / job.w, src.height / job.h);
        const cw = Math.min(src.width, Math.round(job.w * s));
        const ch = Math.min(src.height, Math.round(job.h * s));
        out = await createImageBitmap(
          src,
          Math.floor((src.width - cw) / 2),
          Math.floor((src.height - ch) * (job.focusY ?? 0.5)),
          cw,
          ch,
          { ...OPTS, resizeWidth: job.w, resizeHeight: job.h, resizeQuality: "high" },
        );
        src.close();
      }
      return { id: job.id, bitmap: out };
    }
    if (job.maxW && src.width > job.maxW) {
      out = await createImageBitmap(src, {
        ...OPTS,
        resizeWidth: job.maxW,
        resizeHeight: Math.round((src.height * job.maxW) / src.width),
        resizeQuality: "high",
      });
      src.close();
    }
    const c = new OffscreenCanvas(16, 9);
    const x = c.getContext("2d", { willReadFrequently: true })!;
    x.drawImage(out, 0, 0, 16, 9);
    const d = x.getImageData(0, 0, 16, 9).data;
    const mean: [number, number, number] = [0, 0, 0];
    let textSide = 0;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) {
      const rgb = [d[i], d[i + 1], d[i + 2]].map((v) => (v / 255) ** 2.2);
      for (let k = 0; k < 3; k++) mean[k] += rgb[k] / 144;
      if ((i / 4) % 16 < 9) {
        textSide += rgb[0] * 0.3 + rgb[1] * 0.59 + rgb[2] * 0.11;
        n++;
      }
    }
    return { id: job.id, bitmap: out, luma: textSide / n, mean };
  } finally {
    abort.delete(job.id);
  }
}

self.onmessage = (e: MessageEvent<ImageJob | { cancel: number }>) => {
  const m = e.data;
  if ("cancel" in m) {
    abort.get(m.cancel)?.abort();
    return;
  }
  run(m).then(
    (r) => (self as unknown as Worker).postMessage(r, r.bitmap ? [r.bitmap] : []),
    () => (self as unknown as Worker).postMessage({ id: m.id } satisfies ImageResult),
  );
};
