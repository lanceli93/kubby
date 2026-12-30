import { boxFront, boxRadius, boxSlots } from "./box";
import { clamp, lerp, mixRect, Spring, unit, type Rect } from "./math";
import { breath, phaseOf, tierIndex, TOP_TIER } from "./tiers";
import { SRC_LARGE, SRC_POSTER, SRC_WIDE, type BoxLayers, type Renderer, type TileQuad } from "./renderer";
import type { StageItem, WallSource } from "./types";
import { drawTypePoster, parsePoster } from "./type-poster";
import { resolveImageSrc } from "@/lib/image-utils";

const FADE_MS = 200;

export class Tile {
  readonly x = new Spring(0, 150, 0.95);
  readonly y = new Spring(0, 150, 0.95);
  readonly w = new Spring(100, 150, 0.95);
  readonly h = new Spring(150, 150, 0.95);
  readonly alpha = unit(0, 120, 1);
  /** Lifted onto the slab. */
  readonly up = unit(0, 460, 0.82);
  readonly phase: number;
  tier: number;
  leaving = false;
  /** Lean while it comes out of a box or goes back in. */
  readonly rot = unit(0, 150, 0.95);
  /** Seconds before it starts to move / to fade. */
  private wait = 0;
  private hold = 0;
  /** A box whose posters are in the air draws only its front, 0..1 = its own posters are back. */
  readonly shown = unit(1, 900, 1);
  private late = 0;
  /** On its way out of or into a box: how far above the others it is drawn. 0 = an ordinary tile. */
  flight = 0;
  /** Not on screen before the list changed. */
  fresh = true;

  constructor(
    readonly key: string,
    public index: number,
    public item: StageItem | null,
  ) {
    this.phase = phaseOf(item?.id ?? key);
    this.tier = tierIndex(item?.rating);
  }

  place(r: Rect, jump: boolean) {
    for (const k of ["x", "y", "w", "h"] as const) {
      if (jump) this[k].set(r[k]);
      else this[k].target = r[k];
    }
  }

  step(dt: number): boolean {
    let m = this.up.step(dt);
    const pending = this.wait > 0 || this.hold > 0 || this.late > 0;
    if (this.wait > 0) this.wait -= dt;
    else for (const k of ["x", "y", "w", "h", "rot"] as const) m = this[k].step(dt) || m;
    if (this.hold > 0) this.hold -= dt;
    else m = this.alpha.step(dt) || m;
    if (this.late > 0) this.late -= dt;
    else m = this.shown.step(dt) || m;
    if (this.flight && !this.leaving && !m && !pending) this.land();
    return m || pending;
  }

  fly(o: { flight: number; stiffness: number; wait?: number; hold?: number; late?: number }) {
    this.flight = o.flight;
    this.late = o.late ?? 0;
    this.wait = o.wait ?? 0;
    this.hold = o.hold ?? 0;
    for (const k of ["x", "y", "w", "h", "rot"] as const) this[k].stiffness = o.stiffness;
  }

  /** An ordinary tile again. */
  land() {
    this.fly({ flight: 0, stiffness: 150 });
    this.rot.target = 0;
    this.shown.target = 1;
  }

  /** 1 where it belongs, 0 while it is far from there: words stay off a poster in flight. */
  get settled(): number {
    if (!this.flight) return 1;
    return 1 - clamp((Math.abs(this.x.x - this.x.target) + Math.abs(this.y.x - this.y.target) + Math.abs(this.w.x - this.w.target)) / 90);
  }

  /** Current box in content px. */
  box(): Rect {
    return { x: this.x.x, y: this.y.x, w: this.w.x, h: this.h.x };
  }

  /** Where it is headed, in content px. */
  home(): Rect {
    return { x: this.x.target, y: this.y.target, w: this.w.target, h: this.h.target };
  }
}

/** The tiles alive right now: the visible rows plus whatever is still fading out. */
export class TileField {
  readonly tiles = new Map<string, Tile>();
  source: WallSource | null = null;
  scroll = 0;
  private lastRange = "";
  /** Set while drawing when a picture is still sharpening over its blur. */
  isFading = false;

  constructor(private readonly r: Renderer) {}

  setSource(next: WallSource, scroll: number, still: boolean) {
    const prev = this.source;
    const sameList = prev?.key === next.key;
    // keep what is on screen where it is on screen
    const dy = scroll - this.scroll;
    if (dy && !sameList)
      for (const t of this.tiles.values()) {
        t.y.x += dy;
        t.y.target += dy;
      }
    this.source = next;
    this.scroll = scroll;
    this.lastRange = "";
    // same list, but something was added or removed: let the rest close the gap
    const moved = sameList && next.layout.range(scroll, scroll + this.r.height).some((i) => {
      const item = next.item(i);
      const t = item && this.tiles.get(item.key);
      return !!t && t.index !== i;
    });
    this.sync(!still && !!prev && (!sameList || moved));
    if (still || !prev || sameList) return;
    if (next.scope) this.pourOut(this.tiles.get(`b:${next.scope}`));
    else if (prev.scope) this.gather(this.tiles.get(`b:${prev.scope}`));
  }

  clear() {
    this.tiles.clear();
    this.source = null;
    this.scroll = 0;
    this.lastRange = "";
  }

  /** The films of a library leave its box and lay themselves out. */
  private pourOut(box: Tile | undefined) {
    const inside = box?.item?.box?.posters;
    if (!box || !inside?.length) return;
    const slots = boxSlots(box.box(), inside.length, clamp(box.up.x));
    let n = 0;
    for (const t of this.tiles.values()) {
      if (t.leaving || t.item?.box) continue;
      if (!t.fresh) { // it was on the shelf itself: from there, above the others
        t.fly({ flight: 10, stiffness: 235 });
        continue;
      }
      const i = t.item?.poster ? inside.indexOf(t.item.poster) : -1;
      const { rect, rot } = slots[Math.max(i, 0)]; // the rest hides behind the one in front
      const r = t.item?.wide ? { ...rect, h: (rect.w * 9) / 16 } : rect;
      for (const k of ["x", "y", "w", "h"] as const) {
        t[k].x = r[k];
        t[k].v = 0;
      }
      t.rot.x = rot;
      t.rot.target = 0;
      t.alpha.set(1);
      t.fly({ flight: t.item?.wide ? 0.5 : i >= 0 ? 9 - i : 1, stiffness: 235, wait: i >= 0 ? 0 : Math.min(n++ * 0.0025, 0.07) });
    }
    box.fly({ flight: 20, stiffness: 150 });
    box.shown.set(0);
    box.alpha.stiffness = 700;
  }

  /** ...and go back into it. */
  private gather(box: Tile | undefined) {
    const inside = box?.item?.box?.posters;
    if (!box || !inside?.length) return;
    const slots = boxSlots(box.home(), inside.length, 0);
    for (const t of this.tiles.values()) {
      if (t.item?.box) continue;
      if (!t.leaving) {
        if (!t.fresh) t.fly({ flight: 10, stiffness: 300 });
        continue;
      }
      const i = t.item?.poster ? inside.indexOf(t.item.poster) : -1;
      const { rect, rot } = slots[Math.max(i, 0)];
      t.place(t.item?.wide ? { ...rect, h: (rect.w * 9) / 16 } : rect, false);
      t.rot.target = rot;
      t.up.set(0);
      const wide = !!t.item?.wide; // a still has no place among the posters: it goes behind them and fades on the way
      t.fly({ flight: wide ? 0.5 : i >= 0 ? 9 - i : 1, stiffness: 380, hold: wide ? 0.05 : 0.42 });
      t.alpha.stiffness = wide ? 500 : 9000;
    }
    box.alpha.stiffness = 420;
    box.shown.set(0);
    box.shown.target = 1;
    box.fly({ flight: 20, stiffness: 150, hold: 0.09, late: 0.29 });
  }

  /** Make tiles match the visible rows. `animate` = the order changed, let them glide. */
  sync(animate: boolean) {
    const s = this.source;
    if (!s) return;
    const H = this.r.height;
    const idx = s.layout.range(this.scroll - 40, this.scroll + H + 40);
    const sig = `${idx[0]}:${idx.length}`;
    if (!animate && sig === this.lastRange) return;
    this.lastRange = sig;
    const seen = new Set<string>();
    for (const t of this.tiles.values()) t.fresh = false;
    for (const i of idx) {
      const item = s.item(i);
      if (!item) s.request(i);
      const key = item ? item.key : `ph:${i}`;
      if (seen.has(key)) continue;
      seen.add(key);
      let t = this.tiles.get(key);
      const rect = s.layout.rect(i);
      if (!t) {
        t = new Tile(key, i, item);
        t.place(rect, true);
        if (animate) t.alpha.stiffness = 120;
        else t.alpha.set(1);
        this.tiles.set(key, t);
      } else {
        if (t.leaving && t.flight) t.land(); // called back in mid-air
        t.index = i;
        if (item && item !== t.item) {
          t.item = item;
          t.tier = tierIndex(item.rating);
        }
        // a tile that was off to the side of the new order joins from where it is
        t.place(rect, !animate);
      }
      t.leaving = false;
      t.alpha.target = 1;
    }
    for (const [k, t] of this.tiles) {
      if (seen.has(k) || t.leaving) continue;
      if (animate && t.item) {
        t.leaving = true;
        t.alpha.target = 0;
        t.alpha.stiffness = 420;
      } else this.tiles.delete(k);
    }
  }

  /** Data arrived or changed without a new order. */
  refresh() {
    this.lastRange = "";
    this.sync(false);
  }

  setScroll(y: number): boolean {
    if (y === this.scroll) return false;
    this.scroll = y;
    this.sync(false);
    return true;
  }

  step(dt: number): boolean {
    let moving = false;
    for (const [k, t] of this.tiles) {
      moving = t.step(dt) || moving;
      if (t.leaving && t.alpha.x < 0.004) this.tiles.delete(k);
    }
    return moving;
  }

  byIndex(i: number): Tile | null {
    const s = this.source;
    if (!s || i < 0) return null;
    const item = s.item(i);
    return this.tiles.get(item ? item.key : `ph:${i}`) ?? null;
  }

  /** Tile box on screen, following the lift onto `dock`. */
  screenBox(t: Tile, dock?: Rect): Rect {
    const a = t.alpha.x;
    const s = t.flight ? 1 : lerp(0.86, 1, a);
    const b = t.box();
    const r = { x: b.x + (b.w * (1 - s)) / 2, y: b.y - this.scroll + (b.h * (1 - s)) / 2, w: b.w * s, h: b.h * s };
    return dock && t.up.x > 0.001 ? mixRect(r, dock, t.up.x) : r;
  }

  hasTopTier(except: Tile | null): boolean {
    for (const t of this.tiles.values()) if (t.tier === TOP_TIER && t !== except && t.alpha.x > 0.5) return true;
    return false;
  }

  /** Start loads: what is visible first, then the rows ahead. */
  prefetch(direction: number) {
    const s = this.source;
    if (!s) return;
    const H = this.r.height;
    const a = this.scroll - H * (direction < 0 ? 1.1 : 0.5);
    const b = this.scroll + H + H * (direction < 0 ? 0.5 : 1.1);
    const list = s.layout.range(a, b);
    // reading order on screen, then the rows ahead, then the ones behind
    const rank = (i: number) => {
      const r = s.layout.rect(i);
      const y = r.y - this.scroll;
      if (y + r.h > 0 && y < H) return y / H;
      const off = y < 0 ? -y / H : y / H - 1;
      return 2 + off + (y < 0 === direction < 0 ? 0 : 1);
    };
    list.sort((i, j) => rank(i) - rank(j));
    let budget = this.r.posters.layers - 12;
    for (const i of list) {
      const item = s.item(i);
      budget -= item?.box?.posters.length ?? 1;
      if (budget < 0) break;
      if (item?.box) item.box.posters.forEach((p, k) => this.r.poster(p, 1 + rank(i) + k * 0.4));
      else if (item) this.picture(item, 1 + rank(i));
      else s.request(i);
    }
  }

  private picture(item: StageItem, priority?: number) {
    const { r } = this;
    if (item.wide) {
      const path = item.still ?? item.poster;
      if (path && parsePoster(path).kind === "file") return r.wide.want(path, () => resolveImageSrc(path, 640), priority);
      return r.wide.want(`blank:${item.title}`, () => drawTypePoster(r.wide.width, r.wide.height, "", "", r.font, item.title), priority);
    }
    const path = item.poster;
    return path ? r.poster(path, priority) : null;
  }

  /** The sharper copy used by the slab and by the card when it opens. */
  sharpen(item: StageItem) {
    const path = item.poster;
    if (item.wide || !path) return null;
    return this.r.poster(path, 0, true);
  }

  /** Texture for a tile's face: [layer, source, sharp 0..1]. */
  face(item: StageItem, now: number): { layer: number; source: number; sharp: number } {
    const e = this.picture(item); // always touched, so it is still there when the large copy goes
    if (!item.wide && item.poster) {
      const big = this.r.large.peek(item.poster);
      if (big?.ready) return { layer: big.layer, source: SRC_LARGE, sharp: 1 };
    }
    const source = item.wide ? SRC_WIDE : SRC_POSTER;
    if (!e?.ready) return { layer: -1, source, sharp: 0 };
    const k = clamp((now - e.since) / FADE_MS);
    if (k < 1) this.isFading = true;
    return { layer: e.layer, source, sharp: k * k * (3 - 2 * k) };
  }

  quad(t: Tile, rect: Rect, o: { now: number; u: number; angle: number; slabRadius: number }): TileQuad {
    const { item } = t;
    const up = clamp(t.up.x);
    const f = item ? this.face(item, o.now) : { layer: -1, source: SRC_POSTER, sharp: 0 };
    let blurLayer = -1;
    if (item?.blur && f.sharp < 1 && !item.wide) {
      const b = this.r.blurs.want(item.blur, () => item.blur!, -1);
      if (b?.ready) blurLayer = b.layer;
    }
    const label = t.settled > 0.01 ? item?.label : undefined;
    return {
      rect,
      layer: f.layer,
      source: f.source,
      radius: lerp(9 * o.u, o.slabRadius, up),
      rot: t.rot.x,
      alpha: t.alpha.x * (item ? 1 : 0.7),
      mode: 0,
      tier: t.tier,
      angle: o.angle,
      raised: up,
      blurLayer,
      sharp: f.sharp,
      progress: item?.progress ?? -1,
      labelLayer: label ? this.r.labels.want({ ...label, width: t.w.target }) : -1,
      labelAlpha: label ? (1 - clamp(up * 2.2)) * t.settled : 0,
    };
  }

  /** The picture of a page, whole: on its way to where it belongs, or there. */
  cover(s: { poster: string | null; blur?: string | null }, rect: Rect, radius: number, alpha: number, now: number): TileQuad | null {
    if (!s.poster) return null;
    const base = this.r.poster(s.poster, 0);
    const big = this.r.poster(s.poster, 0, true);
    const e = big?.ready ? big : base?.ready ? base : null;
    const since = Math.min(big?.ready ? big.since : Infinity, base?.ready ? base.since : Infinity);
    const k = clamp((now - since) / FADE_MS);
    if (e && k < 1) this.isFading = true;
    const blur = k < 1 && s.blur ? this.r.blurs.want(s.blur, () => s.blur!, -1) : null;
    if (!e && !blur?.ready) return null;
    return {
      rect, layer: e?.layer ?? -1, source: e === big && e ? SRC_LARGE : SRC_POSTER, radius, rot: 0, alpha, mode: 0, tier: 0, angle: 0, raised: 0,
      blurLayer: blur?.ready ? blur.layer : -1, sharp: k * k * (3 - 2 * k), progress: -1, labelLayer: -1, labelAlpha: 0,
    };
  }

  headingQuads(): TileQuad[] {
    const { headings: cache, height } = this.r;
    return (this.source?.headings ?? []).flatMap((h) => {
      const y = h.y - this.scroll;
      if (y > height || y + cache.h < 0) return [];
      const layer = cache.want({ title: h.text, sub: h.sub, align: "left", lines: 1, width: cache.w });
      return [{
        rect: { x: h.x, y, w: cache.w, h: cache.h }, layer: 0, source: SRC_POSTER, radius: 0, rot: 0, alpha: 1, mode: 2 as const, tier: 0,
        angle: 0, raised: 0, blurLayer: -1, sharp: 0, progress: -1, labelLayer: layer, labelAlpha: 1,
      }];
    });
  }

  /** Title, year and score under a poster. */
  private captionQuad(t: Tile, rect: Rect, u: number): TileQuad | null {
    const c = t.item?.caption;
    const cache = this.r.labels;
    if (!c || rect.y + rect.h > this.r.height || t.settled < 0.01 || (t.leaving && t.flight)) return null;
    const rem = u * 16;
    return {
      rect: { x: rect.x + rect.w / 2 - cache.w / 2, y: rect.y + rect.h + 2.5 * rem - cache.h, w: cache.w, h: cache.h },
      layer: 0, source: SRC_POSTER, radius: 0, rot: 0, alpha: t.alpha.x * t.settled * (1 - clamp(t.up.x * 1.6)), mode: 2, tier: c.tier, angle: 0, raised: 0, blurLayer: -1, sharp: 0, progress: -1,
      labelLayer: cache.want({ title: c.title, sub: c.sub, right: c.right, align: "left", lines: 1, width: t.w.target, below: true }), labelAlpha: 1,
    };
  }

  /** Libraries on the shelf, and the one films are just leaving or entering on top. */
  boxes(rem: number, now: number): BoxLayers | null {
    const out: BoxLayers = { rest: [], top: [] };
    for (const t of this.tiles.values()) {
      const box = t.item?.box;
      if (!box || t.alpha.x < 0.004) continue;
      const rect = this.screenBox(t);
      if (rect.y > this.r.height + 60 || rect.y + rect.h < -60) continue;
      const lit = clamp(t.up.x, 0, 1.2);
      const front = boxFront(rect, rem);
      const { x, y } = { x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 };
      const cards = boxSlots(rect, box.posters.length, lit).map(({ rect: r, rot }, i) => {
        const e = this.r.poster(box.posters[i]);
        const k = e?.ready ? clamp((now - e.since) / FADE_MS) : 0;
        if (e?.ready && k < 1) this.isFading = true;
        return { x: r.x + r.w / 2 - x, y: r.y + r.h / 2 - y, w: r.w, h: r.h, rot, layer: e?.ready ? e.layer : -1, sharp: k };
      });
      (t.flight ? out.top : out.rest).push({
        rect, alpha: t.alpha.x, shown: t.shown.x, radius: boxRadius(rect, rem), front, lit,
        labelLayer: this.r.labels.want({ title: t.item!.title, right: box.note, align: "left", lines: 1, width: t.w.target, front: boxFront(t.home(), rem) }),
        cards: cards.reverse(),
      });
    }
    return out.rest.length || out.top.length ? out : null;
  }

  /** Ambient light first, then resting tiles, then whatever is lifted. `away`: its picture is on the way somewhere else. */
  quads(dockOf: (t: Tile) => Rect | undefined, away: Tile | null, o: { now: number; u: number; time: number; still: boolean; slabRadius: number }): TileQuad[] {
    const glow: TileQuad[] = [];
    const rest: TileQuad[] = [];
    const out: TileQuad[] = [];
    const top: TileQuad[] = [];
    const words: TileQuad[] = [];
    const air: TileQuad[] = [];
    const lift = new Map<TileQuad, number>();
    for (const t of this.tiles.values()) {
      if (t.alpha.x < 0.004 || t.item?.box) continue;
      const rect = this.screenBox(t, dockOf(t));
      if (rect.y > this.r.height + 60 || rect.y + rect.h < -60) continue;
      const w = this.captionQuad(t, this.screenBox(t), o.u);
      if (w) words.push(w);
      const angle = t.tier === TOP_TIER ? breath(o.time, t.phase, o.still).angle : 0;
      const q = this.quad(t, rect, { now: o.now, u: o.u, angle, slabRadius: o.slabRadius });
      const base = t.item?.poster && !t.item.wide ? this.r.posters.peek(t.item.poster) : null;
      if (base?.ready && !(t.flight && t.leaving)) glow.push({ ...q, layer: base.layer, mode: 1, alpha: q.alpha * t.settled }); // a pile of posters would shine
      if (t === away) continue;
      (t.up.x > 0.001 ? top : t.flight ? air : t.leaving ? out : rest).push(q);
      if (t.flight && t.up.x <= 0.001) lift.set(q, t.flight);
    }
    top.sort((a, b) => a.raised - b.raised);
    air.sort((a, b) => lift.get(a)! - lift.get(b)!);
    return [...glow, ...words, ...out, ...rest, ...air, ...top];
  }
}
