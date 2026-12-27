import { clamp, lerp, Spring, unit } from "./math";
import type { GlassFrame } from "./renderer";

/** Where the drop should be: a free blob, or spread flat as the slab over an item. */
export interface DropTarget {
  x: number;
  y: number;
  hx: number;
  hy: number;
  r: number;
  /** 0 drop, 1 slab. */
  flat: number;
  frost?: number;
}

interface Bead {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  grow: number;
  t: number;
}

/** The one piece of liquid that follows the pointer and becomes the slab over a poster. */
export class Drop {
  readonly x = new Spring(0, 620, 0.84);
  readonly y = new Spring(0, 620, 0.84);
  readonly hx = new Spring(0, 560, 0.76);
  readonly hy = new Spring(0, 560, 0.76);
  readonly r = new Spring(0, 560, 0.9);
  readonly flat = unit(0, 300, 1);
  readonly frost = unit(0, 300, 1);
  /** Words and buttons are only there once the slab has arrived. */
  readonly settled = unit(0, 260, 1);
  private readonly stretch = unit(1, 380, 0.26);
  private dir: [number, number] = [1, 0];
  private readonly tail = [360, 250].map((k) => ({ x: new Spring(0, k, 0.9), y: new Spring(0, k, 0.9) }));
  private beads: Bead[] = [];
  private cool = 0;

  aim(t: DropTarget) {
    this.x.target = t.x;
    this.y.target = t.y;
    this.hx.target = t.hx;
    this.hy.target = t.hy;
    this.r.target = t.r;
    this.flat.target = t.flat;
    this.frost.target = t.frost ?? 0;
    if (this.hx.x < 1 && !this.hx.v && t.hx > 0) this.moveTo(t.x, t.y); // nothing visible yet: appear in place
  }

  moveTo(x: number, y: number) {
    this.x.set(x);
    this.y.set(y);
    this.x.target = x;
    for (const t of this.tail) {
      t.x.set(x);
      t.y.set(y);
    }
  }

  /** The page scrolled under it: move along without disturbing the springs. */
  shift(dy: number) {
    for (const s of [this.y, this.tail[0].y, this.tail[1].y]) {
      s.x += dy;
      s.target += dy;
    }
    for (const b of this.beads) b.y += dy;
  }

  /** Jump to a slab, e.g. while a card shrinks back into it. */
  pin(x: number, y: number, hx: number, hy: number, r: number) {
    this.moveTo(x, y);
    this.hx.set(hx);
    this.hy.set(hy);
    this.r.set(r);
    this.flat.set(1);
    this.stretch.set(1);
  }

  vanish() {
    for (const k of ["hx", "hy", "r", "flat", "settled", "frost"] as const) this[k].set(0);
    this.beads = [];
  }

  press() {
    this.stretch.v -= 2.4;
  }

  /** Remaining distance to the target, px. */
  get distance() {
    return Math.abs(this.x.x - this.x.target) + Math.abs(this.hx.x - this.hx.target) * 2;
  }

  step(dt: number, still: boolean, docked: boolean, u: number): boolean {
    let act = false;
    const pvx = this.x.v;
    const pvy = this.y.v;
    for (const k of ["x", "y", "hx", "hy", "r", "flat", "frost"] as const) act = this[k].step(dt) || act;
    const v = Math.hypot(this.x.v, this.y.v);
    const free = 1 - this.flat.x;
    if (v > 60) {
      const a = this.x.v / v;
      const b = this.y.v / v;
      const s = a * this.dir[0] + b * this.dir[1] < 0 ? -1 : 1;
      const m = 1 - Math.exp(-dt / 0.03);
      const dx = lerp(this.dir[0], a * s, m);
      const dy = lerp(this.dir[1], b * s, m);
      const l = Math.hypot(dx, dy) || 1;
      this.dir = [dx / l, dy / l];
    }
    this.stretch.target = still ? 1 : 1 + Math.min(v / 4200, 0.42) * free;
    act = this.stretch.step(dt) || act;
    this.tail[0].x.target = this.x.x;
    this.tail[0].y.target = this.y.x;
    this.tail[1].x.target = this.tail[0].x.x;
    this.tail[1].y.target = this.tail[0].y.x;
    for (const t of this.tail) {
      act = t.x.step(dt) || act;
      act = t.y.step(dt) || act;
    }
    this.cool -= dt;
    const jerk = Math.hypot(this.x.v - pvx, this.y.v - pvy) / Math.max(dt, 0.004);
    if (!still && this.cool < 0 && v > 2300 && jerk > 14000 && this.hx.x > 10) {
      this.cool = 0.09;
      this.eject(pvx, pvy, u);
    }
    act = this.stepBeads(dt, free) || act;
    this.settled.target = docked ? 1 - clamp((this.distance - 8) / 50) : 0;
    return this.settled.step(dt) || act;
  }

  private eject(vx: number, vy: number, u: number) {
    if (this.beads.length >= 5) return;
    const a = Math.atan2(vy, vx) + (Math.random() - 0.5) * 1.1;
    const v = Math.hypot(vx, vy) * (0.35 + Math.random() * 0.3);
    this.beads.push({
      x: this.tail[1].x.x, y: this.tail[1].y.x, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
      r: (6.5 + Math.random() * 7) * u, grow: 0, t: 0,
    });
  }

  private stepBeads(dt: number, free: number): boolean {
    if (!this.beads.length) return false;
    this.beads = this.beads.filter((b) => {
      b.t += dt;
      if (this.hx.target === 0) { // nothing left to flow back to
        b.r *= Math.exp(-dt * 16);
        if (b.r < 0.5) return false;
      }
      b.grow = Math.min(1, b.grow + dt * 9);
      const drag = Math.exp(-dt * 3.4);
      b.vx *= drag;
      b.vy *= drag;
      if (b.t > 0.2) { // drawn back into the drop
        const k = Math.min(1, (b.t - 0.2) * 2.4) * 95;
        const dx = this.x.x - b.x;
        const dy = this.y.x - b.y;
        const c = Math.exp(-dt * 5.5 * Math.min(1, b.t));
        b.vx = (b.vx + dx * k * dt) * c;
        b.vy = (b.vy + dy * k * dt) * c;
        if (Math.abs(dx) < Math.max(this.hx.x - b.r, 6) && Math.abs(dy) < Math.max(this.hy.x - b.r, 6)) {
          if (free > 0.5) this.stretch.v += 0.9;
          return false;
        }
        if (b.t > 2.2) b.r *= Math.exp(-dt * 8);
        if (b.r < 0.5) return false;
      }
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      return true;
    });
    return true;
  }

  /** `thickness` thins the slab out as it merges with the card or fades (0..1). */
  draw(f: GlassFrame, u: number, slabRadius: number, thickness: number, still: boolean) {
    const e = clamp(this.flat.x);
    const r = Math.max(this.r.x, 0);
    const hx = Math.max(this.hx.x, 0);
    const hy = Math.max(this.hy.x, 0);
    const before = f.n;
    if (thickness > 0.02) f.body(this.x.x, this.y.x, hx, hy, r, lerp(r, slabRadius, e), lerp(r * 0.66, 19 * u, e) * thickness, 30 * u, e, this.frost.x);
    // index 0 is the only body the shader may stretch
    f.stretch = f.n > before ? [this.dir[0], this.dir[1], lerp(1, clamp(this.stretch.x, 0.68, 1.6), 1 - e)] : [1, 0, 1];
    if (hx > 6 && e < 0.95 && !still)
      this.tail.forEach((t, i) => {
        const q = Math.min(hx, hy) * (i ? 0.4 : 0.62) * (1 - e);
        f.body(t.x.x, t.y.x, q, q, q, q, q * 0.7, 34 * u * (1 - e) + 1, 0, 0);
      });
    for (const b of this.beads) {
      const q = b.r * b.grow;
      f.body(b.x, b.y, q, q, q, q, q * 0.75, lerp(24, 8, e) * u, 0, 0);
    }
  }
}
