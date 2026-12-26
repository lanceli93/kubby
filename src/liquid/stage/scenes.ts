import { clamp, unit, type Rect, type Spring } from "./math";
import type { LayerCache } from "./layer-cache";
import type { Renderer, SceneDraw } from "./renderer";
import type { Still } from "./still-cache";
import { TIER_LOOKS, tierIndex } from "./tiers";
import type { StageScene } from "./types";
import { resolveImageSrc } from "@/lib/image-utils";

const STILL_FADE_MS = 240;

/** Text the page wants drawn into the picture, so that glass refracts it. */
export interface SceneText {
  /** Red = title ink (glows), green = tinted, alpha = coverage; see README. */
  canvas: HTMLCanvasElement | OffscreenCanvas;
  /** Viewport px. */
  rect: Rect;
  /** Title size in px, sets the halo radius. */
  size: number;
}

export interface Slot {
  scene: StageScene | null;
  still: Still | null;
  text: SceneText | null;
  textTex: WebGLTexture | null;
  textDirty: boolean;
  dirty: boolean;
}

export type SwitchKind = "slide" | "card" | "fade";

interface Switch {
  q: Spring;
  kind: SwitchKind;
  dir: number;
  from: Rect | null;
}

/** Two picture slots and the move from one to the other. */
export class Scenes {
  readonly slots: [Slot, Slot] = [0, 1].map(() => ({
    scene: null, still: null, text: null, textTex: null, textDirty: false, dirty: true,
  })) as [Slot, Slot];
  base = 0;
  sw: Switch | null = null;
  private queued: { scene: StageScene; kind: SwitchKind; dir: number; from: Rect | null } | null = null;
  /** 1 = shaded for text, 0 = the bare picture (playback is starting). */
  readonly scrim = unit(1, 90, 1);
  readonly dim = unit(0, 200, 1);

  constructor(private readonly r: Renderer) {}

  /** The slot that is (or is becoming) the current picture. */
  get top(): number {
    return this.sw ? 1 - this.base : this.base;
  }

  get current(): StageScene | null {
    return this.queued?.scene ?? this.slots[this.top].scene;
  }

  private put(slot: number, scene: StageScene) {
    const s = this.slots[slot];
    if (s.scene?.id !== scene.id) {
      s.text = null;
      s.textDirty = true;
    }
    s.scene = scene;
    s.still = null;
    s.dirty = true;
  }

  /** Replace everything at once (the card from the wall covers the change). */
  reset(scene: StageScene) {
    this.sw = null;
    this.queued = null;
    this.scrim.set(1);
    this.put(this.base, scene);
  }

  /** Same picture, better information (the page has loaded its data). */
  update(scene: StageScene) {
    if (this.queued?.scene.id === scene.id) {
      this.queued.scene = scene;
      return;
    }
    for (const s of this.slots)
      if (s.scene?.id === scene.id) {
        if (s.scene.still !== scene.still) s.still = null;
        s.scene = scene;
        s.dirty = true;
      }
  }

  go(scene: StageScene, kind: SwitchKind, dir: number, from: Rect | null) {
    if (this.current?.id === scene.id) return;
    if (this.sw) { // one is under way: hurry it up, keep only the latest wish
      this.queued = { scene, kind, dir, from };
      this.sw.q.stiffness = 700;
      return;
    }
    this.put(1 - this.base, scene);
    this.sw = { q: unit(0, kind === "fade" ? 140 : 210, 1), kind, dir, from };
    this.sw.q.target = 1;
    this.sw.q.v = kind === "fade" ? 2 : 4;
  }

  /** Finish instantly (closing starts from a single picture). */
  commit() {
    if (!this.sw) return;
    this.base = 1 - this.base;
    this.sw = null;
    if (this.queued) {
      const q = this.queued;
      this.queued = null;
      this.go(q.scene, q.kind, q.dir, q.from);
    }
  }

  setText(id: string, text: SceneText | null) {
    for (const s of this.slots)
      if (s.scene?.id === id) {
        s.text = text;
        s.textDirty = true;
        s.dirty = true;
      }
  }

  prefetch(scene: { still: string | null }) {
    if (scene.still) this.r.stills.want(this.r.stillUrl(scene.still), 5);
  }

  step(dt: number, still: boolean): boolean {
    let act = this.scrim.step(dt);
    act = this.dim.step(dt) || act;
    if (act) this.markDirty();
    if (this.sw) {
      act = true;
      if (still) this.sw.q.stiffness = 400;
      this.sw.q.step(dt);
      if (this.sw.q.x > 0.9985) this.commit();
    }
    return act;
  }

  markDirty() {
    for (const s of this.slots) s.dirty = true;
  }

  /** Refresh textures; returns true while a picture is still fading in. */
  refresh(now: number): boolean {
    let fading = false;
    const live = this.sw ? [this.base, 1 - this.base] : [this.base];
    for (const i of live) {
      const s = this.slots[i];
      if (!s.scene) continue;
      if (s.scene.still) s.still = this.r.stills.want(this.r.stillUrl(s.scene.still), 0);
      if (s.still?.tex && now - s.still.since < STILL_FADE_MS + 40) {
        s.dirty = true;
        fading = true;
      }
    }
    return fading;
  }

  get ready(): boolean {
    const s = this.slots[this.top];
    return !!s.scene && (!s.scene.still || !!s.still?.tex || !!s.still?.failed);
  }

  /** The poster doubles as the picture until (or instead of) the still. */
  posterLayer(scene: StageScene, posters: LayerCache): number {
    const path = scene.poster;
    if (!path) return -1;
    const e = posters.want(path, () => resolveImageSrc(path, posters.width <= 256 ? 360 : 480), 0);
    return e?.ready ? e.layer : -1;
  }

  describe(i: number, now: number, rem: number): SceneDraw {
    const { gl } = this.r;
    const s = this.slots[i];
    const scene = s.scene!;
    if (s.textDirty) {
      if (s.textTex) gl.deleteTexture(s.textTex);
      s.textTex = null;
      if (s.text) {
        s.textTex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, s.textTex);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, s.text.canvas);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      }
      s.textDirty = false;
    }
    const tex = s.still?.tex ?? null;
    const luma = tex ? s.still!.luma : 0.1;
    const look = TIER_LOOKS[tierIndex(scene.rating)];
    const size = s.text?.size ?? rem * 4;
    const k = tex ? clamp((now - s.still!.since) / STILL_FADE_MS) : 0;
    const r = s.text?.rect;
    return {
      still: tex,
      stillMix: k * k * (3 - 2 * k),
      aspect: s.still?.aspect ?? 16 / 9,
      posterLayer: this.posterLayer(scene, this.r.posters),
      // bright pictures get less exposure and a deeper shade under the words
      floor: clamp(0.05 / Math.max(luma, 0.03), 0.035, 0.42),
      exposure: clamp(1.1 - luma * 0.55, 0.62, 1),
      scrim: this.scrim.x,
      dim: this.dim.x,
      mobile: scene.scrim === "bottom",
      text: s.textTex,
      textRect: r ? [r.x, r.y, r.w, r.h] : [0, 0, 0, 0],
      tint: [...look.rgb, look.coat ? 1 : 0],
      glow: [size * look.blur[0] * 0.026, size * look.blur[1] * 0.026, look.glow[0] * 0.24, look.glow[1] * 0.15],
    };
  }

  free() {
    for (const s of this.slots) {
      if (s.textTex) this.r.gl.deleteTexture(s.textTex);
      s.textTex = null;
      s.textDirty = true;
      s.still = null;
      s.dirty = true;
    }
  }
}
