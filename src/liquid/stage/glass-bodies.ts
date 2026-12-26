import { glassEntries, type GlassEntry } from "../glass-registry";
import { clamp, lerp, mixRect, smoothstep, SpringRect, Spring, unit, type Rect } from "./math";
import type { GlassFrame } from "./renderer";

interface Body {
  entry: GlassEntry;
  rect: SpringRect;
  /** Last measured box. */
  seen: Rect | null;
  /** 0 gone, 1 there. */
  show: Spring;
  radius: number;
  origin: Rect | null;
  thumb: { x: Spring; w: Spring; y: number; h: number; on: boolean } | null;
  covered: boolean;
  gone: boolean;
}

const toRect = (r: DOMRect): Rect => ({ x: r.x, y: r.y, w: r.width, h: r.height });
const INTERACTIVE = "button, a, label, input, [role=button], [role=slider]";

/** Glass for registered DOM controls: measured, sprung, drawn. */
export class GlassBodies {
  private readonly bodies = new Map<GlassEntry, Body>();
  private stale = true;
  private atOnce = true;

  /** The stage takes over from CSS glass: be there on the first frame, don't grow in. */
  appearAtOnce() {
    this.atOnce = true;
    this.stale = true;
  }

  /** Something moved; re-measure on the next frame. */
  invalidate() {
    this.stale = true;
  }

  private measureEl(el: HTMLElement): Rect | null {
    if (!el.isConnected || el.closest("[data-glass-hidden]")) return null;
    const r = el.getBoundingClientRect();
    return r.width < 2 || r.height < 2 ? null : toRect(r);
  }

  measure() {
    if (!this.stale) return;
    this.stale = false;
    const live = glassEntries();
    for (const e of live) if (!this.bodies.has(e)) this.bodies.set(e, this.create(e));
    for (const b of this.bodies.values()) {
      b.gone = !live.has(b.entry);
      const r = b.gone ? null : this.measureEl(b.entry.el);
      if (!r) {
        b.show.target = 0;
        continue;
      }
      const panel = b.entry.shape === "panel";
      if (!b.seen || b.show.x < 0.02 || panel) b.rect.jump(r);
      else {
        // moving is followed exactly (the words inside move with the DOM); only a change of size springs
        const s = b.seen;
        const cx = r.x + r.w / 2 - (s.x + s.w / 2);
        const cy = r.y + r.h / 2 - (s.y + s.h / 2);
        if (Math.abs(r.w - s.w) < 0.5 && Math.abs(r.h - s.h) < 0.5) b.rect.shift(cx, cy);
        b.rect.aim(r);
      }
      b.seen = r;
      b.radius = parseFloat(getComputedStyle(b.entry.el).borderTopLeftRadius) || 0;
      if (b.show.target === 0 && panel) b.origin = this.originOf(b.entry, r);
      b.show.target = 1;
      if (this.atOnce) b.show.set(1);
      this.measureThumb(b);
    }
    this.atOnce = false;
    this.cover();
  }

  private create(entry: GlassEntry): Body {
    const panel = entry.shape === "panel";
    return {
      entry, rect: new SpringRect(330, 0.8), seen: null, show: panel ? unit(0, 420, 0.86) : unit(0, 190, 0.74),
      radius: 0, origin: null, thumb: null, covered: false, gone: false,
    };
  }

  private originOf(entry: GlassEntry, r: Rect): Rect {
    const from = entry.from?.();
    if (from) return toRect(from.getBoundingClientRect());
    return { x: r.x + r.w * 0.35, y: r.y, w: r.w * 0.3, h: Math.min(44, r.h) };
  }

  private measureThumb(b: Body) {
    const el = b.entry.thumb?.();
    if (!b.entry.thumb) return;
    const t = (b.thumb ??= { x: new Spring(0, 420, 0.8), w: new Spring(0, 420, 0.8), y: 0, h: 0, on: false });
    if (!el) {
      t.on = false;
      return;
    }
    const r = el.getBoundingClientRect();
    const o = b.seen!;
    t.y = r.y + r.height / 2 - o.y; // relative to the body, so scrolling does not disturb the spring
    t.h = r.height / 2;
    const x = r.x + r.width / 2 - o.x;
    if (!t.on || b.show.x < 0.3) {
      t.x.set(x);
      t.w.set(r.width / 2);
    } else {
      t.x.target = x;
      t.w.target = r.width / 2;
    }
    t.on = true;
  }

  /** A panel hides the bodies it lies over; two bodies in one field would show through each other. */
  private cover() {
    const panels = [...this.bodies.values()].filter((b) => b.entry.shape === "panel" && b.seen && b.show.target === 1);
    for (const b of this.bodies.values()) {
      if (b.entry.shape === "panel" || !b.seen) continue;
      const s = b.seen;
      b.covered = panels.some((p) => {
        const r = p.seen!;
        const w = Math.min(r.x + r.w, s.x + s.w) - Math.max(r.x, s.x);
        const h = Math.min(r.y + r.h, s.y + s.h) - Math.max(r.y, s.y);
        return w > 0 && h > 0 && w * h > s.w * s.h * 0.35;
      });
    }
  }

  step(dt: number, still: boolean): boolean {
    let act = false;
    for (const [k, b] of this.bodies) {
      if (still) {
        b.rect.settle();
        b.show.set(b.show.target);
      }
      act = b.rect.step(dt) || act;
      act = b.show.step(dt) || act;
      if (b.thumb) {
        act = b.thumb.x.step(dt) || act;
        act = b.thumb.w.step(dt) || act;
      }
      if (b.gone && b.show.x < 0.01) this.bodies.delete(k);
    }
    return act;
  }

  draw(f: GlassFrame, u: number) {
    const panels: Body[] = [];
    const groups = new Map<string, number>();
    let next = 1;
    for (const b of this.bodies.values()) {
      const v = b.show.x;
      if (v < 0.02 || b.covered) continue;
      if (b.entry.shape === "panel") {
        panels.push(b);
        continue;
      }
      const { x, y, hx: w, hy: h } = b.rect;
      const { shape, group } = b.entry;
      let id = group ? groups.get(group) : undefined;
      if (id === undefined) {
        id = next++;
        if (group) groups.set(group, id);
      }
      const hy = h.x * v;
      const hx = lerp(Math.min(w.x, h.x), w.x, clamp(v * 1.2 - 0.2)) * Math.min(v * 1.4, Math.max(1, v));
      const r = Math.min(hx, hy);
      if (shape === "orb") {
        // grouped orbs (play) are clear and melt together; single ones carry an icon over posters, so a bit of frost
        const long = clamp((w.x / Math.max(h.x, 1) - 1) / 2);
        f.body(x.x, y.x, hx, hy, r, r * lerp(0.8, 0.7, long), r * lerp(0.46, 0.4, long), 26 * u, lerp(0.55, 1, long), group && b.rect.hx.target > 30 * u ? long * 0.5 : 0.42, id);
      } else if (shape === "track") f.body(x.x, y.x, hx, hy, r, 12 * u, 8 * u, 6 * u, 1, 0.16, id);
      else f.body(x.x, y.x, hx, hy, Math.min(b.radius || r, r), 15 * u, 10 * u, 26 * u, 1, 0.52, id);
      const t = b.thumb;
      if (t?.on) f.thumb(x.x - w.x + t.x.x, y.x - h.x + t.y, t.w.x, t.h, smoothstep(0.6, 1, v), 0);
    }
    for (const b of panels) {
      const v = b.show.x;
      const full: Rect = { x: b.rect.x.x - b.rect.hx.x, y: b.rect.y.x - b.rect.hy.x, w: b.rect.hx.x * 2, h: b.rect.hy.x * 2 };
      const r = b.origin ? mixRect(b.origin, full, v) : full;
      const k = clamp(v * 1.6);
      f.body(r.x + r.w / 2, r.y + r.h / 2, r.w / 2, r.h / 2, lerp(Math.min(r.w, r.h) / 2, b.radius || 26 * u, clamp(v)), 17 * u, 11 * u * k, 1, 1, lerp(0.5, 0.9, k), next++);
    }
  }

  /** The control under the pointer, if it belongs to registered glass (panels excluded). */
  hovered(target: Element | null): { rect: Rect; round: boolean } | null {
    if (!target) return null;
    for (const b of this.bodies.values()) {
      if (b.gone || b.covered || b.show.target === 0 || b.entry.shape === "panel" || !b.entry.el.contains(target)) continue;
      const el = target.closest<HTMLElement>(INTERACTIVE);
      const hit = el && (b.entry.el.contains(el) || el === b.entry.el) ? el : b.entry.el;
      return { rect: toRect(hit.getBoundingClientRect()), round: b.entry.shape === "orb" };
    }
    return null;
  }

  inside(target: Element | null): boolean {
    if (!target) return false;
    for (const b of this.bodies.values()) if (!b.gone && b.entry.el.contains(target)) return true;
    return false;
  }

  /** Is the pointer within `d` px of any control? Over the still the drop only condenses there. */
  near(x: number, y: number, d: number): boolean {
    for (const b of this.bodies.values()) {
      if (b.gone || b.show.target === 0 || b.entry.shape === "panel" || !b.seen) continue;
      const s = b.seen;
      const dx = Math.max(s.x - x, x - s.x - s.w, 0);
      const dy = Math.max(s.y - y, y - s.y - s.h, 0);
      if (Math.hypot(dx, dy) < d) return true;
    }
    return false;
  }

  get panelOpen(): boolean {
    for (const b of this.bodies.values()) if (b.entry.shape === "panel" && b.show.target === 1) return true;
    return false;
  }

  rectOf(el: HTMLElement): Rect | null {
    for (const b of this.bodies.values()) if (b.entry.el === el && b.show.x > 0.02) {
      const { x, y, hx, hy } = b.rect;
      return { x: x.x - hx.x, y: y.x - hy.x, w: hx.x * 2, h: hy.x * 2 };
    }
    return null;
  }

  showOf(el: HTMLElement): number {
    for (const b of this.bodies.values()) if (b.entry.el === el) return clamp(b.show.x);
    return 0;
  }
}
