import type { DropTarget } from "./drop";
import type { GlassBodies } from "./glass-bodies";
import { clamp, smoothstep, Spring, unit, type Rect } from "./math";
import type { GlassFrame } from "./renderer";
import { MAX_BEADS } from "./shaders/marks";
import type { StillCache } from "./still-cache";

// Bookmark timeline: a glass tube with hard glass beads in it, liquid up to the
// playback position, and a lens (the slab) that opens above a bead. The page
// owns every DOM element; this moves them and draws the glass. See README.

export interface TimelineMark {
  id: string;
  /** Seconds. */
  t: number;
  /** #rrggbb */
  color: string;
  /** Frame shown in the lens. `crop` = [x, y, w, h] in fractions of the picture. */
  shot?: { url: string; aspect: number; crop?: [number, number, number, number] } | null;
}

export interface TimelineOptions {
  /** The tube: an element registered as glass with shape "track". */
  el: HTMLElement;
  duration: number;
  /** Seconds; null = no liquid. */
  position: number | null;
  marks: readonly TimelineMark[];
  /** Element riding on a bead (its icon), centred on it by the engine. */
  icon?: (id: string) => HTMLElement | null;
  /** Shown on the lead bead of a crowded spot instead of its icon. */
  onGroup?: (id: string, count: number) => void;
  /** Floating element filled by the page with the active mark; `[data-lens-text]` inside it is measured. */
  lens: () => HTMLElement | null;
  /** The bead under the pointer / keyboard changed: render its content into the lens. */
  onActive: (id: string | null) => void;
  /** Small time tip above the pointer. */
  tip?: () => HTMLElement | null;
  formatTime?: (s: number) => string;
}

interface Bead {
  mark: TimelineMark;
  rgb: [number, number, number];
  x: number;
  p: number;
  off: Spring;
  r: Spring;
  wide: Spring;
  lit: Spring;
  solo: boolean;
  lead: boolean;
  count: number;
  gone: boolean;
}

interface Fall {
  id: string;
  y: number;
  v: number;
  t: number;
}

const linear = (hex: string): [number, number, number] =>
  [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255) ** 2.2) as [number, number, number];

export interface TimelineContext {
  bodies: GlassBodies;
  stills: StillCache;
  view: { w: number; h: number; dpr: number; rem: number; u: number };
  pointer: { x: number; y: number; in: boolean };
  still: boolean;
  /** The slab right now: centre, half size, arrival 0..1. */
  slab: { x: number; y: number; hx: number; hy: number; settled: number };
}

export class Timeline {
  private opt: TimelineOptions | null = null;
  private beads: Bead[] = [];
  private groups: Bead[][] = [];
  private readonly level = unit(0, 60, 1);
  private readonly fillA = unit(0, 120, 1);
  private readonly slosh = unit(0, 90, 0.22);
  private fall: Fall | null = null;
  private keyed: string | null = null;
  private active: string | null = null;
  private hinted: string | null = null;
  private lensRect: Rect | null = null;
  private lensPic = 0; // height of the picture part
  private holdUntil = 0;
  private muteUntil = 0;
  private shotA = 0;

  constructor(private readonly wake: () => void) {}

  set(opt: TimelineOptions | null) {
    const was = this.opt;
    this.opt = opt;
    if (!opt) {
      this.hideLens(was);
      this.beads = [];
      this.fall = null;
      this.keyed = this.active = null;
      this.lensRect = null;
      this.wake();
      return;
    }
    const known = new Map(this.beads.map((b) => [b.mark.id, b]));
    const next = new Set(opt.marks.map((m) => m.id));
    for (const m of opt.marks) {
      const b = known.get(m.id);
      if (b) {
        b.mark = m;
        b.rgb = linear(m.color);
        b.gone = false;
      } else
        this.beads.push({
          mark: m, rgb: linear(m.color), x: 0, p: 0, off: new Spring(0, 260, 1), r: new Spring(0, 300, 1),
          wide: new Spring(0, 260, 1), lit: unit(0, 200, 1), solo: true, lead: false, count: 1, gone: false,
        });
    }
    for (const b of this.beads) if (!next.has(b.mark.id)) b.gone = true;
    if (this.keyed && !next.has(this.keyed)) this.keyed = null;
    const on = opt.position != null;
    if (on && was?.position == null) this.level.set(0);
    if (on && was?.position != null) this.slosh.v += clamp((opt.position! - was.position) / 400, -7, 7);
    this.fillA.target = on ? 1 : 0;
    if (on) this.level.target = clamp(opt.position! / Math.max(opt.duration, 1));
    this.wake();
  }

  get enabled() {
    return !!this.opt;
  }

  get lensOpen() {
    return !!this.lensRect;
  }

  get fading() {
    return !this.lensRect && this.shotA > 0;
  }

  /** Keyboard selection; null returns to the pointer. */
  select(id: string | null) {
    this.keyed = id;
    this.wake();
  }

  /** Light a bead without opening its lens, e.g. while its card below is hovered. */
  light(id: string | null) {
    if (this.hinted === id) return;
    this.hinted = id;
    this.wake();
  }

  /** Keep the lens shut for a moment (after a click on a bead started playback). */
  mute(ms = 700) {
    this.muteUntil = performance.now() + ms;
  }

  /** A new bookmark falls into the tube; call right before it is added to `marks`. */
  dropIn(id: string) {
    this.fall = { id, y: 0, v: 0, t: 0 };
    this.wake();
  }

  /** What a click at clientX means. */
  at(x: number, bodies: GlassBodies): { id: string } | { time: number } | null {
    if (!this.opt) return null;
    if (this.active) return { id: this.active };
    return { time: this.timeAt(x, bodies) };
  }

  private span(bodies: GlassBodies): { x0: number; w: number; y: number; hy: number; left: number; right: number } | null {
    const r = this.opt && bodies.rectOf(this.opt.el);
    if (!r) return null;
    const hy = r.h / 2;
    return { x0: r.x + hy + 5, w: Math.max(r.w - 2 * hy - 10, 1), y: r.y + hy, hy, left: r.x, right: r.x + r.w };
  }

  private timeAt(x: number, bodies: GlassBodies): number {
    const s = this.span(bodies);
    return s ? clamp((x - s.x0) / s.w) * this.opt!.duration : 0;
  }

  /** Which bead is active: under the pointer, or held while the pointer travels up to the lens. */
  private pick(c: TimelineContext): string | null {
    const s = this.span(c.bodies)!;
    const now = performance.now();
    const { pointer: p, view } = c;
    if (now < this.muteUntil) return null;
    if (this.keyed) return this.keyed;
    if (!p.in) return null;
    let best: string | null = null;
    let d = 15 * view.u;
    if (Math.abs(p.y - s.y) < s.hy + 7 * view.u)
      for (const b of this.beads) {
        if (b.gone || !b.solo) continue;
        const e = Math.abs(b.x - p.x);
        if (e < d) {
          d = e;
          best = b.mark.id;
        }
      }
    if (best) {
      this.holdUntil = now + 130;
      return best;
    }
    if (this.active && this.lensRect) {
      const l = this.lensRect;
      const pad = 12 * view.u;
      const bx = this.beads.find((b) => b.mark.id === this.active)?.x ?? 0;
      const inLens = p.x > l.x - pad && p.x < l.x + l.w + pad && p.y > l.y - pad && p.y < l.y + l.h + pad;
      const onStem = Math.abs(p.x - bx) < 46 * view.u && p.y > l.y && p.y < s.y;
      if (inLens || onStem) {
        this.holdUntil = now + 130;
        return this.active;
      }
      if (now < this.holdUntil) {
        this.wake(); // look again when the grace period is over
        return this.active;
      }
    }
    return null;
  }

  /** Where the drop should go; null = the timeline does not want it. */
  target(c: TimelineContext): DropTarget | null {
    if (!this.opt) return null;
    const s = this.span(c.bodies);
    if (!s || c.bodies.showOf(this.opt.el) < 0.6) {
      this.lensRect = null;
      return null;
    }
    const id = this.pick(c);
    if (id !== this.active) {
      this.active = id;
      this.opt.onActive(id);
    }
    const { u } = c.view;
    const bead = id ? this.beads.find((b) => b.mark.id === id) : null;
    if (bead) {
      const r = (this.lensRect = this.layoutLens(bead, s, c));
      return { x: r.x + r.w / 2, y: r.y + r.h / 2, hx: r.w / 2, hy: r.h / 2, r: 22 * u, flat: 1 };
    }
    this.lensRect = null;
    const p = c.pointer;
    if (this.keyed || !p.in) return null;
    const crowded = this.groups.some((g) => g.length > 1 && !g[0].solo && Math.abs(p.x - g[0].x) < 22 * u);
    if (Math.abs(p.y - s.y) < s.hy + 8 * u && p.x > s.left + 6 * u && p.x < s.right - 6 * u && !crowded) {
      const r = s.hy + 5 * u;
      return { x: p.x, y: s.y, hx: r, hy: r, r, flat: 0 };
    }
    return null;
  }

  private layoutLens(b: Bead, s: { y: number; hy: number }, c: TimelineContext): Rect {
    const { rem, w: W } = c.view;
    const el = this.opt!.lens();
    const aspect = b.mark.shot?.aspect ?? 16 / 9;
    const w = Math.min((b.mark.shot ? (aspect > 1 ? 19.5 : 12.2) : 15) * rem, W - 1.6 * rem);
    if (el && el.style.width !== `${w}px`) el.style.width = `${w}px`;
    const text = el?.querySelector<HTMLElement>("[data-lens-text]")?.offsetHeight ?? 4 * rem;
    const top = s.y - s.hy - 0.8 * rem;
    const pic = b.mark.shot ? Math.min(w / aspect, top - text - 0.8 * rem) : 0;
    const h = pic + text + (pic ? 0.35 * rem : 0);
    this.lensPic = pic;
    return { x: clamp(b.x - w / 2, 0.8 * rem, W - w - 0.8 * rem), y: top - h, w, h };
  }

  step(dt: number, c: TimelineContext): boolean {
    if (!this.opt) return false;
    const s = this.span(c.bodies);
    if (!s) return false;
    const { u } = c.view;
    let act = false;
    if (this.fall) {
      act = true;
      const f = this.fall;
      if (f.t === 0) f.y = s.y - Math.min(c.view.h * 0.36, 330);
      f.t += dt;
      if (f.t > 0.22) {
        f.v += 2300 * dt;
        f.y += f.v * dt;
      }
      if (f.y >= s.y - 3 || f.t > 3 || c.still) {
        const b = this.beads.find((q) => q.mark.id === f.id);
        b?.r.set(4);
        this.fall = null;
      }
    }
    this.regroup(s, c, u);
    for (const b of this.beads) {
      if (b.gone) b.r.target = 0;
      if (this.fall?.id === b.mark.id) b.r.set(0);
      for (const q of [b.off, b.r, b.wide, b.lit]) act = q.step(dt) || act;
      b.x = b.p + b.off.x;
    }
    this.beads = this.beads.filter((b) => !(b.gone && b.r.x < 0.6));
    for (const q of [this.level, this.fillA, this.slosh]) act = q.step(dt) || act;
    if (!this.lensRect && this.shotA > 0) act = true;
    return act;
  }

  /** Beads closer than their own width become one counted capsule until the pointer comes near. */
  private regroup(s: { x0: number; w: number; y: number; left: number; right: number }, c: TimelineContext, u: number) {
    const r = 10.8 * u;
    const p = c.pointer;
    this.groups = [];
    for (const b of this.beads.filter((q) => !q.gone).sort((a, q) => a.mark.t - q.mark.t)) {
      b.p = s.x0 + clamp(b.mark.t / Math.max(this.opt!.duration, 1)) * s.w;
      const g = this.groups.at(-1);
      if (g && b.p - g.at(-1)!.p < 23.5 * u) g.push(b);
      else this.groups.push([b]);
    }
    for (const g of this.groups) {
      const n = g.length;
      const mid = g.reduce((a, b) => a + b.p, 0) / n;
      const gap = 26 * u;
      const half = ((n - 1) * gap) / 2;
      const near = p.in && !this.keyed && Math.abs(p.y - s.y) < 46 * u && Math.abs(p.x - mid) < half + 34 * u;
      const open = n === 1 || near || g.some((b) => b.mark.id === this.active || b.mark.id === this.hinted);
      const at = clamp(mid, s.left + half + 17 * u, s.right - half - 17 * u);
      g.forEach((b, i) => {
        const on = b.mark.id === this.active || b.mark.id === this.hinted;
        const lead = i === n >> 1;
        if ((b.solo !== open || b.count !== n || b.lead !== lead) && lead) this.opt!.onGroup?.(b.mark.id, open ? 1 : n);
        b.solo = open;
        b.lead = lead;
        b.count = n;
        b.off.target = n === 1 ? 0 : open ? at - half + i * gap - b.p : mid - b.p;
        b.r.target = open ? r * (on ? 1.12 : 1) : lead ? r : 0;
        b.wide.target = !open && lead ? 6.5 * u : 0;
        b.lit.target = on ? 1 : 0;
      });
    }
  }

  /** Tube, beads, lens picture. Also moves the page's elements onto the glass. */
  draw(f: GlassFrame, dt: number, c: TimelineContext) {
    const { slab, view } = c;
    const { u, rem } = view;
    f.slab = [slab.x, slab.y, slab.hx, slab.hy];
    const opt = this.opt;
    const s = this.span(c.bodies);
    if (!opt || !s) {
      f.tube = [0, -99, 1, 1];
      f.fill = [0, 0, 0, 0];
      f.shotAlpha = this.shotA = 0;
      return;
    }
    const v = c.bodies.showOf(opt.el);
    const lens = this.lensRect;
    const bead = lens ? this.beads.find((b) => b.mark.id === this.active) : null;
    const shot = bead?.mark.shot ?? null;
    if (lens && bead) {
      if (slab.settled > 0.02) {
        const y0 = slab.y + slab.hy - 4 * u;
        const y1 = s.y - s.hy + 4 * u;
        const w = 4.5 * u * clamp(slab.settled * 1.3);
        if (y1 > y0) f.body(bead.x, (y0 + y1) / 2, w, (y1 - y0) / 2, w, w, w * 0.55, 5 * u, 1, 0.1);
      }
      const k = lens.h > 0 ? this.lensPic / lens.h : 0;
      f.info = [slab.x, slab.y - slab.hy + 2 * slab.hy * k - 1.6 * rem * Math.min(k * 4, 1), slab.hx, 1.7 * rem];
      f.infoAlpha = slab.settled;
      if (shot && this.lensPic > 0) {
        const tex = c.stills.want(shot.url, 0);
        const [cx, cy, cw, ch] = shot.crop ?? [0, 0, 1, 1];
        // keep the picture's proportions when the lens had to be shorter
        const want = (cw * tex.aspect * this.lensPic) / lens.w;
        const hh = Math.min(ch, want);
        f.shotTex = tex.tex;
        f.shot = [slab.x - slab.hx, slab.y - slab.hy, 2 * slab.hx, 2 * slab.hy * k];
        f.shotUV = [cx, cy + (ch - hh) * 0.35, cw, hh];
        f.shotLod = 0;
        this.shotA = tex.tex ? Math.max(smoothstep(0, 0.55, slab.settled), 0) : 0;
      } else this.shotA = 0;
    } else if (this.shotA > 0) {
      this.shotA = Math.max(0, this.shotA - dt * 9);
      f.shot = [slab.x - slab.hx, slab.y - slab.hy, 2 * slab.hx, 2 * slab.hy * 0.66];
    } else f.shotTex = null;
    f.shotAlpha = this.shotA;
    if (this.fall) {
      const q = 15 * u * smoothstep(0, 0.2, this.fall.t);
      const x = this.beads.find((b) => b.mark.id === this.fall!.id)?.p ?? s.x0;
      f.body(x, this.fall.y, q * (1 - Math.min(this.fall.v / 6000, 0.2)), q * (1 + Math.min(this.fall.v / 3500, 0.4)), q, q, q * 0.75, 14 * u, 0, 0);
    }

    f.tube = v > 0.02 ? [(s.left + s.right) / 2, s.y, ((s.right - s.left) / 2) * v, s.hy] : [0, -99, 1, 1];
    f.fill = [s.x0 + this.level.x * s.w, 1, this.slosh.x, clamp(this.fillA.x) * v];
    if (v > 0.02)
      for (const b of this.beads) {
        const icon = opt.icon?.(b.mark.id);
        if (icon) {
          icon.style.transform = `translate(${b.x}px, ${s.y}px) translate(-50%, -50%)`;
          icon.style.opacity = b.gone || !(b.solo || b.lead) ? "0" : String(clamp(b.r.x / (9 * u) - 0.2) * v);
        }
        if (f.nBeads >= MAX_BEADS || b.r.x < 0.4) continue;
        const i = f.nBeads++ * 4;
        f.beads.set([b.x, s.y, Math.max(b.r.x, 0) * v, b.lit.x], i);
        f.beadColors.set([...b.rgb, Math.max(b.wide.x, 0)], i);
      }

    const el = opt.lens();
    if (el) {
      if (lens) {
        el.style.height = `${lens.h}px`;
        el.style.transform = `translate(${lens.x}px, ${lens.y}px)`;
      }
      el.style.opacity = lens ? String(clamp(slab.settled * 1.4 - 0.4)) : "0";
      el.style.pointerEvents = lens && slab.settled > 0.6 ? "auto" : "none";
    }
    const tip = opt.tip?.();
    if (tip) {
      const p = c.pointer;
      const on = !lens && !this.keyed && p.in && Math.abs(p.y - s.y) < s.hy + 8 * u && p.x > s.left && p.x < s.right;
      tip.style.opacity = on ? "1" : "0";
      if (on) {
        tip.textContent = (opt.formatTime ?? String)(this.timeAt(p.x, c.bodies));
        tip.style.transform = `translate(calc(${p.x}px - 50%), ${s.y - s.hy - 1.75 * rem}px)`;
      }
    }
  }

  private hideLens(o: TimelineOptions | null) {
    const el = o?.lens();
    if (!el) return;
    el.style.opacity = "0";
    el.style.pointerEvents = "none";
  }
}
