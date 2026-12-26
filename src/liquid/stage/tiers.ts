import { getTier } from "@/lib/tier";

// Personal-rating look, shared by the wall edge, the glass coating and the
// title halo. Index 0 = no effect (unrated, or C and below).
export interface TierLook {
  name: string;
  /** Linear tint. */
  rgb: readonly [number, number, number];
  /** Coating strength on the glass edge. */
  coat: number;
  /** Halo behind the letters: [near, far]. */
  glow: readonly [number, number];
  /** Halo blur radii in design px (1/16 rem). */
  blur: readonly [number, number];
}

export const TIER_LOOKS: readonly TierLook[] = [
  { name: "", rgb: [1, 1, 1], coat: 0, glow: [0, 0], blur: [2, 8] },
  { name: "B", rgb: [0.17, 0.38, 0.86], coat: 0.5, glow: [0.34, 0.02], blur: [1.2, 7] },
  { name: "A", rgb: [0.44, 0.24, 0.84], coat: 0.64, glow: [0.5, 0.05], blur: [2.4, 7] },
  { name: "S", rgb: [0.84, 0.075, 0.065], coat: 0.8, glow: [0.72, 0.1], blur: [3.0, 8] },
  { name: "SS", rgb: [1, 0.37, 0.095], coat: 0.74, glow: [0.64, 0.12], blur: [3.6, 9] },
  { name: "SSS", rgb: [1, 0.7, 0.33], coat: 1, glow: [1.05, 1.75], blur: [1.5, 9] },
];

export const TOP_TIER = 5;

export function tierIndex(rating: number | null | undefined): number {
  if (rating == null || rating <= 0) return 0;
  const i = TIER_LOOKS.findIndex((t) => t.name === getTier(rating));
  return Math.max(i, 0);
}

/** SSS light: swell 0..1, orbit angle around the edge, and the gleam's travel across the title. */
export interface Breath {
  swell: number;
  angle: number;
  /** -1.05 → 1.05, always left to right, then starts over. */
  sweep: number;
}

const SWELL_PERIOD = 3.4;
const ORBIT_PERIOD = 7;
const SWEEP_PERIOD = 3.6;
const TAU = Math.PI * 2;

/**
 * Pure function of the clock, so frames can be dropped freely while the page
 * is at rest. `phase` (0..1) keeps neighbouring SSS items out of step.
 */
export function breath(t: number, phase: number, still: boolean): Breath {
  if (still) return { swell: 0.86, angle: -2.2, sweep: -0.25 };
  return {
    swell: 0.5 + 0.5 * Math.sin((t * TAU) / SWELL_PERIOD + phase * TAU),
    angle: ((t * TAU) / ORBIT_PERIOD + phase * TAU - 2.2) % TAU,
    sweep: ((t / SWEEP_PERIOD + phase) % 1) * 2.1 - 1.05,
  };
}

/** Stable 0..1 phase from an id. */
export function phaseOf(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return ((h >>> 0) % 997) / 997;
}
