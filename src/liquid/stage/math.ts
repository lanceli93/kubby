export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const mixRect = (a: Rect, b: Rect, t: number): Rect => ({
  x: lerp(a.x, b.x, t),
  y: lerp(a.y, b.y, t),
  w: lerp(a.w, b.w, t),
  h: lerp(a.h, b.h, t),
});

/** Damped spring, integrated in fixed sub-steps so it is frame-rate independent. */
export class Spring {
  x: number;
  target: number;
  v = 0;

  constructor(
    x = 0,
    public stiffness = 520,
    public damping = 0.86, // ratio: 1 = critically damped
    private readonly epsilon = 0.02,
  ) {
    this.x = this.target = x;
  }

  /** Returns true while it is still moving. */
  step(dt: number): boolean {
    if (this.x === this.target && this.v === 0) return false;
    const c = 2 * this.damping * Math.sqrt(this.stiffness);
    const n = Math.max(1, Math.ceil(dt / 0.006));
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      this.v += (this.stiffness * (this.target - this.x) - c * this.v) * h;
      this.x += this.v * h;
    }
    if (Math.abs(this.target - this.x) < this.epsilon && Math.abs(this.v) < this.epsilon * 12) {
      this.x = this.target;
      this.v = 0;
    }
    return true;
  }

  set(x: number) {
    this.x = this.target = x;
    this.v = 0;
  }

  get moving() {
    return this.x !== this.target || this.v !== 0;
  }
}

/** Spring for 0..1 quantities. */
export const unit = (x: number, stiffness: number, damping: number) =>
  new Spring(x, stiffness, damping, 0.0008);

const RECT_KEYS = ["x", "y", "hx", "hy"] as const;

/** Rectangle as centre + half size, every component on its own spring. */
export class SpringRect {
  x: Spring;
  y: Spring;
  hx: Spring;
  hy: Spring;

  constructor(stiffness: number, damping: number) {
    this.x = new Spring(0, stiffness, damping);
    this.y = new Spring(0, stiffness, damping);
    this.hx = new Spring(0, stiffness, damping);
    this.hy = new Spring(0, stiffness, damping);
  }

  aim(r: Rect) {
    this.x.target = r.x + r.w / 2;
    this.y.target = r.y + r.h / 2;
    this.hx.target = r.w / 2;
    this.hy.target = r.h / 2;
  }

  jump(r: Rect) {
    this.x.set(r.x + r.w / 2);
    this.y.set(r.y + r.h / 2);
    this.hx.set(r.w / 2);
    this.hy.set(r.h / 2);
  }

  shift(dx: number, dy: number) {
    this.x.x += dx;
    this.x.target += dx;
    this.y.x += dy;
    this.y.target += dy;
  }

  step(dt: number): boolean {
    let moving = false;
    for (const k of RECT_KEYS) moving = this[k].step(dt) || moving;
    return moving;
  }

  settle() {
    for (const k of RECT_KEYS) this[k].set(this[k].target);
  }
}
