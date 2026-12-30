"use client";

import { useEffect, useRef, useState } from "react";
import { extractAmbientColor } from "@/lib/ambient-color";
import { ensureAnalyser } from "@/providers/music-player-provider";

const BARS = 60;
const FFT = 2048;
const LOW = 45; // Hz, first and last column
const HIGH = 13000;
const REST = 0.035;

/**
 * What is really playing, as columns of light. The audio graph belongs to the
 * provider and is never taken apart here: that would silence the music.
 */
export function Spectrum({ blur, playing, volume, className }: { blur: string | null | undefined; playing: boolean; volume: number; className?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const loud = useRef(volume);
  const levels = useRef<Float32Array>(null);
  const [tint, setTint] = useState<[number, number, number] | null>(null);

  useEffect(() => {
    loud.current = volume;
  }, [volume]);
  useEffect(() => {
    let alive = true;
    void extractAmbientColor(blur ?? "").then((c) => alive && setTint(c));
    return () => {
      alive = false;
    };
  }, [blur]);

  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext("2d");
    if (!el || !ctx) return;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const rgb = (tint ?? [150, 152, 190]).map((v) => Math.round(v * 0.45 + 255 * 0.55)).join(" ");
    const level = (levels.current ??= new Float32Array(BARS).fill(REST));
    let raf = 0;
    let alive = true;
    let node: AnalyserNode | null = null;
    let data: Uint8Array<ArrayBuffer> | null = null;
    let w = 0;
    let h = 0;

    const draw = () => {
      ctx.clearRect(0, 0, w, h);
      const light = ctx.createLinearGradient(0, h, 0, 0);
      light.addColorStop(0, `rgb(${rgb} / 0.34)`);
      light.addColorStop(1, `rgb(${rgb} / 0.95)`);
      ctx.fillStyle = light;
      const step = w / BARS;
      const bar = step * 0.52;
      ctx.beginPath();
      for (let i = 0; i < BARS; i++) {
        const tall = Math.max(bar, level[i] * h);
        ctx.roundRect(i * step + (step - bar) / 2, h - tall, bar, tall, bar / 2);
      }
      ctx.fill();
    };
    const frame = () => {
      let moving = false;
      if (node && data && playing) node.getByteFrequencyData(data);
      // The element's volume comes before the analyser: put back what it took.
      const lift = loud.current > 0.02 ? (-20 * Math.log10(loud.current) * 255) / 70 : 0;
      for (let i = 0; i < BARS; i++) {
        let to = REST;
        if (node && data && playing) {
          // Columns are spaced like pitches: at the low end several share a bin, so read between bins.
          const bin = (k: number) => (LOW * (HIGH / LOW) ** (k / BARS) * FFT) / node!.context.sampleRate;
          const mid = bin(i + 0.5);
          const k0 = Math.floor(mid);
          let sum = data[k0] + (data[k0 + 1] - data[k0]) * (mid - k0);
          for (let k = Math.ceil(bin(i)); k < bin(i + 1); k++) sum = Math.max(sum, data[k]);
          const v = sum ? Math.min(1, (sum + lift) / 255) : 0;
          to = Math.max(REST, v ** 1.7 * (0.55 + 0.45 * Math.sin((Math.PI * (i + 0.5)) / BARS)));
        }
        level[i] += (to - level[i]) * (to > level[i] ? 0.6 : 0.16);
        if (Math.abs(to - level[i]) > 0.004) moving = true;
      }
      draw();
      raf = (playing && node) || moving ? requestAnimationFrame(frame) : 0;
    };

    const ro = new ResizeObserver(() => {
      const dpr = devicePixelRatio || 1;
      w = el.clientWidth;
      h = el.clientHeight;
      el.width = Math.round(w * dpr);
      el.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      draw();
    });
    ro.observe(el);
    if (!still && playing)
      void ensureAnalyser().then((a) => {
        if (!alive || !a) return;
        a.fftSize = FFT;
        node = a;
        data = new Uint8Array(new ArrayBuffer(a.frequencyBinCount));
        raf ||= requestAnimationFrame(frame);
      });
    else if (!still) raf = requestAnimationFrame(frame); // sinks when paused
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [tint, playing]);

  return <canvas ref={canvas} aria-hidden className={className} />;
}
