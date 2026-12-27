"use client";

import type { CSSProperties } from "react";
import { cn } from "@/lib/utils";
import { TIER_LOOKS, TOP_TIER, phaseOf, tierIndex } from "@/liquid/stage/tiers";
import styles from "./scene.module.css";

const WIDE = /[\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uff60]/;
/** Rough width in em of the bold face. */
const ems = (text: string) => [...text].reduce((w, c) => w + (WIDE.test(c) ? 1.02 : /[ilIj.,:;'’!|\s]/.test(c) ? 0.3 : /[mwMW]/.test(c) ? 0.9 : /[A-Z0-9]/.test(c) ? 0.68 : 0.57), 0);

/** Widths (em) above which two lines come out larger than one. */
const BREAK = 12;
const BREAK_PHONE = 7.5;

const srgb = (v: number) => Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055));

/** Halo of the stage's glass titles, as a text-shadow. */
function halo(tier: number, gain = 1): string {
  const { rgb, glow, blur } = TIER_LOOKS[tier];
  const c = rgb.map(srgb).join(" ");
  const layer = (radius: number, a: number) => `0 0 ${(radius * 0.05).toFixed(3)}em rgb(${c} / ${Math.min(a, 1).toFixed(3)})`;
  return [layer(blur[0], glow[0] * 0.5 * gain), layer(blur[1] * 0.8, glow[0] * 0.36 * gain), layer(blur[1] * 1.7, (glow[1] * 0.15 + glow[0] * 0.12) * gain)].join(", ");
}

/** Where to break in two: after a colon if there is one, else where the halves are closest. */
function breakAt(text: string): number {
  const colon = text.search(/[:：]/);
  if (colon > 0 && colon < text.length - 2) return colon + 1;
  const total = ems(text);
  let best = -1;
  let off = Infinity;
  for (let i = 1; i < text.length; i++) {
    if (text[i] !== " " && !(WIDE.test(text[i]) && WIDE.test(text[i - 1]))) continue;
    const d = Math.abs(ems(text.slice(0, i)) - total / 2);
    if (d < off) [best, off] = [i, d];
  }
  return best;
}

interface Props {
  children: string;
  /** Personal rating; null switches the halo off. */
  rating?: number | null;
  /** Keeps two SSS titles out of step. */
  id?: string;
  as?: "h1" | "h2" | "p";
  className?: string;
}

/** The big name. One line, or two larger ones once a single line would get small. */
export function SceneTitle({ children: text, rating = null, id = text, as: Tag = "h1", className }: Props) {
  const tier = tierIndex(rating);
  const whole = ems(text);
  const cut = whole > BREAK_PHONE ? breakAt(text) : -1;
  const two = cut > 0 && whole > BREAK;
  const lines = cut > 0 ? [text.slice(0, cut).trimEnd(), text.slice(cut).trimStart()] : [text];
  const longest = Math.max(...lines.map(ems));
  const words = lines.map((l, i) => (
    <span key={i} className={styles.line}>
      {l}{i < lines.length - 1 ? " " : ""}
    </span>
  ));
  const style = {
    "--w": (two ? longest : whole).toFixed(2),
    "--w-phone": longest.toFixed(2),
    textShadow: tier ? halo(tier) : undefined,
  } as CSSProperties;
  return (
    <Tag className={cn(styles.title, className)} style={style} data-two={two || undefined}>
      {words}
      {tier === TOP_TIER && (
        <span aria-hidden className={styles.gleam} style={{ textShadow: halo(tier, 1.5), animationDelay: `${(-3.6 * phaseOf(id)).toFixed(2)}s` }}>
          {words}
        </span>
      )}
    </Tag>
  );
}
