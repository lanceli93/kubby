import { clamp, unit, type Rect } from "./math";
import type { StageItem } from "./types";

// Idle spotlight: when nobody has touched anything for a while, the slab forms
// on one of the visible posters, stays, and moves on to another. It never
// flies across the wall: the old one thins out, the new one forms in place.
// Any input ends it within the same frame.

const WAIT = 6000;
const HOLD = 8000;
/** Items not repeated until this many others had their turn. */
const MEMORY = 8;

export interface SpotCandidate {
  index: number;
  item: StageItem;
  rect: Rect;
}

export interface SpotHost {
  wake: () => void;
  /** Wall in view, nothing open, nobody typing, the pointer not on a poster or a control. */
  spotAllowed: () => boolean;
  spotCandidates: () => SpotCandidate[];
  /** Put the (still invisible) slab on this poster. */
  spotDrop: (rect: Rect) => void;
}

export class Spotlight {
  /** Lit item, or -1. */
  index = -1;
  leaving = false;
  /** Item that was lit when input arrived; the engine reads it once. */
  released = -1;
  private readonly show = unit(0, 70, 1);
  private timer = 0;
  private recent: string[] = [];
  private lastAt: [number, number] | null = null;
  private readonly wait: number;
  private readonly hold: number;

  constructor(private readonly host: SpotHost) {
    // ?spot=800 shortens the wait while developing
    const dev = process.env.NODE_ENV !== "production" ? Number(new URLSearchParams(location.search).get("spot")) : 0;
    this.wait = dev || WAIT;
    this.hold = dev ? dev * 1.6 : HOLD;
  }

  /** 0..1 thickness of the slab; 1 whenever the spotlight is not in charge. */
  get presence() {
    return this.index < 0 ? 1 : clamp(this.show.x);
  }

  /** Someone is here. */
  disturb() {
    if (this.index >= 0) {
      this.released = this.index;
      this.index = -1;
      this.leaving = false;
      this.show.set(0);
      this.host.wake();
    }
    this.arm(this.wait);
  }

  stop() {
    clearTimeout(this.timer);
    this.index = -1;
    this.leaving = false;
    this.show.set(0);
  }

  private arm(ms: number) {
    clearTimeout(this.timer);
    this.timer = window.setTimeout(this.tick, ms);
  }

  private readonly tick = () => {
    if (!this.host.spotAllowed()) {
      if (this.index >= 0) this.disturb();
      else this.arm(Math.min(1500, this.wait));
      return;
    }
    if (this.index >= 0) {
      this.leaving = true; // step() lights the next one once this has thinned out
      this.show.target = 0;
      this.host.wake();
    } else this.light();
  };

  private light() {
    const next = this.pick();
    if (!next) {
      this.arm(this.hold);
      return;
    }
    this.index = next.index;
    this.leaving = false;
    this.recent = [...this.recent, next.item.key].slice(-MEMORY);
    this.lastAt = [next.rect.x + next.rect.w / 2, next.rect.y + next.rect.h / 2];
    this.host.spotDrop(next.rect);
    this.show.set(0.03);
    this.show.target = 1;
    this.arm(this.hold);
    this.host.wake();
  }

  /** Loved, favourite and unseen items more often; never a recent one; rather somewhere else on screen. */
  private pick(): SpotCandidate | null {
    const all = this.host.spotCandidates().filter((c) => (c.item.weight ?? 0) > 0);
    const fresh = all.filter((c) => !this.recent.includes(c.item.key));
    const pool = fresh.length ? fresh : all.filter((c) => c.item.key !== this.recent.at(-1));
    const span = Math.hypot(innerWidth, innerHeight);
    const scored = pool.map((c) => {
      const far = this.lastAt ? Math.hypot(c.rect.x + c.rect.w / 2 - this.lastAt[0], c.rect.y + c.rect.h / 2 - this.lastAt[1]) / span : 0.5;
      return { c, w: c.item.weight! * (0.15 + Math.min(far, 0.6)) };
    });
    let r = Math.random() * scored.reduce((a, s) => a + s.w, 0);
    for (const s of scored) if ((r -= s.w) <= 0) return s.c;
    return scored.at(-1)?.c ?? null;
  }

  step(dt: number): boolean {
    if (this.index < 0) return false;
    const act = this.show.step(dt);
    if (this.leaving && this.show.x < 0.03) {
      this.index = -1;
      this.leaving = false;
      this.light();
      return true;
    }
    return act;
  }
}
