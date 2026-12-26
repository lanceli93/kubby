export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (t: number) => {
  t = clamp(t);
  return t * t * t * (t * (t * 6 - 15) + 10);
};
/** Frame-rate independent exponential approach. */
export const damp = (a: number, b: number, tau: number, dt: number) => a + (b - a) * (1 - Math.exp(-dt / tau));

export const prefersReducedMotion = () =>
  typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Damped spring, semi-implicit; good for things with weight. */
export class Spring {
  v = 0;
  t: number;
  constructor(public x = 0, public k = 170, public c = 22) {
    this.t = x;
  }
  step(dt: number, speed = 1) {
    const k = this.k * speed * speed;
    const c = this.c * speed;
    const n = Math.max(1, Math.ceil(dt / 0.006));
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      this.v += (k * (this.t - this.x) - c * this.v) * h;
      this.x += this.v * h;
    }
    if (this.resting) this.set(this.t);
    return this.x;
  }
  get resting() {
    return Math.abs(this.t - this.x) < 0.0006 && Math.abs(this.v) < 0.004;
  }
  set(x: number) {
    this.x = this.t = x;
    this.v = 0;
  }
}

/** Small deterministic random source: the same gallery always makes the same book. */
export function seeded(text: string) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
}
