"use client";

import { useCallback, useState } from "react";
import styles from "./player.module.css";

// The cover as a large, still wash of colour. Computed once per cover into a
// small bitmap: a CSS blur of this size would be redone on every frame while
// the spectrum moves above it.

const SW = 40;
const SH = 24;
const W = 480;
const H = 288;

/** Three passes of a box blur are close to a gaussian. */
function blur(px: Float32Array, rx: number, ry: number) {
  const out = new Float32Array(px.length);
  const pass = (from: Float32Array, to: Float32Array, dx: number, dy: number, r: number) => {
    for (let y = 0; y < SH; y++)
      for (let x = 0; x < SW; x++)
        for (let c = 0; c < 3; c++) {
          let sum = 0;
          for (let i = -r; i <= r; i++) {
            const sx = Math.min(SW - 1, Math.max(0, x + i * dx));
            const sy = Math.min(SH - 1, Math.max(0, y + i * dy));
            sum += from[(sy * SW + sx) * 3 + c];
          }
          to[(y * SW + x) * 3 + c] = sum / (2 * r + 1);
        }
  };
  for (let i = 0; i < 3; i++) {
    pass(px, out, 1, 0, rx);
    pass(out, px, 0, 1, ry);
  }
}

/** Colours stay, brightness goes: white text has to be readable over any cover. */
function dim(px: Float32Array) {
  for (let i = 0; i < px.length; i += 3) {
    const y = px[i] * 0.2126 + px[i + 1] * 0.7152 + px[i + 2] * 0.0722;
    const k = Math.min(1.5, (0.045 + 0.23 * y ** 0.75) / Math.max(y, 0.02));
    const v = Math.floor(i / 3 / SW) / (SH - 1);
    const shade = k * (1 - 0.42 * v * v);
    for (let c = 0; c < 3; c++) px[i + c] = Math.max(0, y + (px[i + c] - y) * 1.08) * shade + [0.02, 0.02, 0.028][c];
  }
}

function plain(px: Float32Array) {
  for (let i = 0; i < px.length; i += 3) {
    const x = ((i / 3) % SW) / SW;
    const y = Math.floor(i / 3 / SW) / SH;
    const l = 0.16 - 0.1 * Math.min(1, Math.hypot((x - 0.32) * 1.1, y - 0.3));
    px.set([l * 0.98, l, l * 1.16], i);
  }
}

function draw(canvas: HTMLCanvasElement, px: Float32Array) {
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) return;
  const img = ctx.createImageData(W, H);
  for (let y = 0, o = 0; y < H; y++) {
    const fy = (y / (H - 1)) * (SH - 1);
    const y0 = Math.min(SH - 2, Math.floor(fy));
    const ty = fy - y0;
    for (let x = 0; x < W; x++, o += 4) {
      const fx = (x / (W - 1)) * (SW - 1);
      const x0 = Math.min(SW - 2, Math.floor(fx));
      const tx = fx - x0;
      const a = (y0 * SW + x0) * 3;
      const b = a + SW * 3;
      const grain = Math.random() - 0.5; // or dark gradients show steps
      for (let c = 0; c < 3; c++) {
        const top = px[a + c] * (1 - tx) + px[a + 3 + c] * tx;
        const low = px[b + c] * (1 - tx) + px[b + 3 + c] * tx;
        img.data[o + c] = (top * (1 - ty) + low * ty) * 255 + grain + 0.5;
      }
      img.data[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
}

async function paint(canvas: HTMLCanvasElement, src: string | null) {
  const px = new Float32Array(SW * SH * 3);
  try {
    if (!src) throw 0;
    const img = new Image();
    img.src = src;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = SW;
    c.height = SH;
    const ctx = c.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw 0;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, SW, SH);
    const d = ctx.getImageData(0, 0, SW, SH).data;
    for (let i = 0, o = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) px[o++] = d[i + k] / 255;
    blur(px, 4, 3);
    dim(px);
  } catch {
    plain(px);
  }
  draw(canvas, px);
}

function Layer({ src, onIn }: { src: string | null; onIn: () => void }) {
  const ref = useCallback(
    (el: HTMLCanvasElement | null) => {
      if (el) void paint(el, src).then(() => (el.dataset.in = ""));
    },
    [src],
  );
  return <canvas ref={ref} width={W} height={H} onTransitionEnd={onIn} />;
}

/** `src`: the tiny preview of the cover, or nothing. Changes by fading, never moves. */
export function Backdrop({ src }: { src: string | null }) {
  const [layers, setLayers] = useState([{ id: 0, src }]);
  const top = layers[layers.length - 1];
  if (top.src !== src) setLayers([...layers.slice(-2), { id: top.id + 1, src }]);
  return (
    <div aria-hidden className={styles.backdrop}>
      {layers.map((l) => (
        <Layer key={l.id} src={l.src} onIn={() => setLayers((all) => (all.length > 1 ? all.filter((x) => x.id >= l.id) : all))} />
      ))}
    </div>
  );
}
