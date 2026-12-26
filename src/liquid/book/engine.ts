import * as THREE from "three";
import { loadBookFont } from "./compose";
import { makeDesk, type Desk } from "./desk";
import { bendSheet, BOARD, bookThickness, OVERHANG, PH, PW, restPoint, shapeStack, sheet, stack, type Sheet } from "./geometry";
import { failed, known, loadBitmap, measure, measureAll, type ImageMeta } from "./images";
import { estimateLeaves, layoutBook, PAGE_H, PAGE_W, type ImageItem } from "./layout";
import { coverMaterial, edgeMaterial, LAMP, pageMaterial, studio } from "./materials";
import { PageStore, rehearsePrinting } from "./page-store";
import type { BookImage, BookLabels, BookPerson, BookState, PxRect } from "./types";
import { clamp, damp, lerp, prefersReducedMotion, smooth, Spring } from "./util";

/** Camera: fixed distance and angle for the whole life of a book. Only the lens
 *  offset and scale change, so nothing in the picture ever swings or tilts. */
const DIST = 6.4;
const TILT = 1.24;
const COVER_WIDTH = PW + OVERHANG;
const COVER_DEPTH = PH + OVERHANG * 2;

/** Cover snapshots leave this much room around the book for lid and shadow. */
export const COVER_PAD = { x: 0.3, top: 0.2, bottom: 0.2 };
/** width / height of a closed book as the camera sees it. */
export const COVER_ASPECT = COVER_WIDTH / (COVER_DEPTH * Math.sin(TILT) * 1.02);

export interface CoverHandle {
  /** Where the closed book sits on screen right now (without padding). */
  rect(): PxRect;
  canvas: HTMLCanvasElement;
  show(on: boolean): void;
}

interface Lens { s: number; x: number; y: number }

/** A few sheets turning as one; normally a single sheet. */
interface Mover {
  lo: number;
  hi: number;
  s: Spring;
  delay: number;
  twist: number;
  held: boolean;
  /** Lifted a little under the pointer. */
  hint: boolean;
}

interface Leaf { g: Sheet; a: THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial>; b: THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial> }

export type Hit =
  | { kind: "turn"; dir: 1 | -1; v: number }
  | { kind: "photo"; index: number; dir: 1 | -1; v: number }
  | { kind: "page"; dir: 1 | -1; v: number }
  | { kind: "desk"; dir: 1 | -1 };

const mirrorTarget = (w: number, h: number) =>
  new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });

export class BookEngine {
  readonly canvas = document.createElement("canvas");
  private r: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private cam = new THREE.PerspectiveCamera(28, 1, 1, 24);
  private mirror = new THREE.PerspectiveCamera(28, 1, 1, 24);
  private env: THREE.WebGLRenderTarget;
  private refl: THREE.WebGLRenderTarget | null = null;
  private desk: Desk = makeDesk();
  private key = new THREE.SpotLight(LAMP, 1, 0, 0.6, 1, 0);
  private root = new THREE.Group();
  private lid = new THREE.Group();
  private spine!: THREE.Mesh;
  private closed!: THREE.Mesh;
  private stackR!: THREE.Mesh<THREE.BufferGeometry>;
  private stackL!: THREE.Mesh<THREE.BufferGeometry>;
  private edge = edgeMaterial();
  private leaves: Leaf[] = [];
  private store: PageStore | null = null;
  private thick: number;

  private movers: Mover[] = [];
  private left = 0;
  private k = 0;
  private open = new Spring(0, 84, 17.4);
  private speed = 1;

  private mode: "cover" | "full" = "cover";
  private cover: CoverHandle | null = null;
  private hovering = false;
  private g = 0;
  private gT = 0;
  private lamp = 0;
  private from: Lens = { s: 200, x: 0, y: 0 };
  private W = 1;
  private H = 1;
  private dpr = 1;
  private single = false;
  /** Single page view: 0 = left page framed, 1 = right page. */
  private side = 1;
  private sideT = 1;
  private zoom: Lens = { s: 1, x: 0, y: 0 };
  private zoomT: Lens = { s: 1, x: 0, y: 0 };

  private raf = 0;
  private last = 0;
  private frames = 0;
  private stale = true;
  private dead = false;
  private laidOut = false;
  private closing: (() => void) | null = null;
  private still = prefersReducedMotion();
  private ray = new THREE.Raycaster();
  private drag: { m: Mover; startX: number; startT: number; to: number; side: number } | null = null;
  private pan: { x: number; y: number; zx: number; zy: number } | null = null;
  private swipe: { x: number; side: number } | null = null;
  private stateKey = "";

  onState: ((s: BookState) => void) | null = null;
  /** Reduced motion: called right before the picture changes, with the old frame still on the canvas. */
  onCut: ((canvas: HTMLCanvasElement) => void) | null = null;
  readonly ready: Promise<void>;

  constructor(readonly person: BookPerson, readonly images: BookImage[], private labels: BookLabels) {
    this.r = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true, premultipliedAlpha: true, powerPreference: "high-performance" });
    this.r.toneMapping = THREE.NeutralToneMapping;
    this.r.shadowMap.enabled = true;
    this.r.shadowMap.type = THREE.PCFShadowMap;
    this.r.shadowMap.autoUpdate = false;
    this.r.setClearColor(0, 0);
    // Reading compile logs stalls the first frame; the shaders are fixed.
    this.r.debug.checkShaderErrors = false;
    this.env = studio(this.r);
    this.thick = bookThickness(images.length);
    this.canvas.addEventListener("webglcontextlost", (e) => e.preventDefault());
    this.canvas.addEventListener("webglcontextrestored", () => {
      this.store?.clear();
      this.focusPages();
      this.wake();
    });

    const el = TILT;
    this.cam.position.set(0, Math.sin(el) * DIST, Math.cos(el) * DIST);
    this.cam.lookAt(0, 0, 0);
    this.cam.updateMatrixWorld();
    // The same camera seen from under the table, for the reflection.
    this.mirror.position.set(0, -Math.sin(el) * DIST, Math.cos(el) * DIST);
    this.mirror.lookAt(0, 0, 0);
    this.mirror.updateMatrixWorld();

    this.scene.environment = this.env.texture;
    this.scene.environmentIntensity = 0.32;
    const k = this.key;
    k.position.set(-4.1, 5.7, -0.9);
    k.target.position.set(0, 0, 0.05);
    k.intensity = 3.15;
    k.castShadow = true;
    k.shadow.mapSize.set(2048, 2048);
    k.shadow.radius = 1;
    k.shadow.bias = -0.0006;
    k.shadow.normalBias = 0.016;
    k.shadow.camera.near = 3;
    k.shadow.camera.far = 13;
    const fill = new THREE.DirectionalLight("#fbe3cb", 0.5);
    fill.position.set(4, 5, 4);
    this.scene.add(k, k.target, fill, new THREE.AmbientLight("#fbe0c4", 0.46), this.desk.mesh, this.root);
    this.ready = this.build();
  }

  /* ------------------------------------------------------------ building */

  private async build() {
    const pick = this.coverIndex();
    const meta = pick < 0 ? known({ path: "" }) : await measure(this.images[pick]);
    const [photo] = await Promise.all([
      pick < 0 ? null : loadBitmap(this.images[pick].path, 960, new AbortController().signal).catch(() => meta.thumb),
      loadBookFont(),
      this.desk.load(this.r),
    ]);
    if (this.dead) return;
    const m = coverMaterial(this.person, meta, photo);
    const { pages } = layoutBook(this.person, [{ ...meta, aspect: null }], [0], this.labels);
    await rehearsePrinting(this.r, pages[0], meta, photo);
    if (this.dead) return;
    if (photo instanceof ImageBitmap) photo.close();

    const board = (w: number, d: number) => new THREE.BoxGeometry(w, BOARD, d);
    const mesh = (g: THREE.BufferGeometry, mat: THREE.Material | THREE.Material[]) => {
      const o = new THREE.Mesh(g, mat);
      o.castShadow = o.receiveShadow = true;
      return o;
    };
    const { cloth, cover, endpaper } = m;
    const back = mesh(board(COVER_WIDTH, COVER_DEPTH).translate(COVER_WIDTH / 2, 0, 0), [cloth, cloth, endpaper, cloth, cloth, cloth]);
    back.position.y = BOARD / 2;
    this.spine = mesh(board(this.thick, COVER_DEPTH).translate(this.thick / 2, 0, 0), cloth);
    const front = mesh(board(COVER_WIDTH, COVER_DEPTH).translate(COVER_WIDTH / 2, 0, 0), [cloth, cloth, cover, endpaper, cloth, cloth]);
    this.lid.add(front);
    const paperTop = new THREE.MeshStandardMaterial({ color: "#e4e4e2", roughness: 0.8 });
    const block = this.thick - BOARD * 2;
    this.closed = mesh(new THREE.BoxGeometry(PW, block, PH).translate(PW / 2, this.thick / 2, 0), [this.edge, this.edge, paperTop, this.edge, this.edge, this.edge]);
    this.stackR = new THREE.Mesh(stack(), this.edge);
    this.stackL = new THREE.Mesh(stack(), this.edge);
    for (const s of [this.stackR, this.stackL]) {
      s.castShadow = s.receiveShadow = true;
      s.frustumCulled = false;
      s.visible = false;
    }
    this.root.add(back, this.spine, this.lid, this.closed, this.stackR, this.stackL);
    this.leaf(0);
    this.pose();
    this.leaves[0].a.visible = this.leaves[0].b.visible = true;
    // A dress rehearsal: compile, then draw one full frame nobody sees, so opening the book never waits for a shader.
    this.W = innerWidth;
    this.H = innerHeight;
    this.r.setSize(this.W, this.H, false);
    this.refl = mirrorTarget(Math.ceil(this.W / 2), Math.ceil(this.H / 2));
    this.desk.u.uRefl.value = this.refl.texture;
    await this.r.compileAsync(this.scene, this.cam).catch(() => {});
    if (this.dead) return;
    this.r.setRenderTarget(this.refl);
    await this.r.compileAsync(this.scene, this.mirror).catch(() => {});
    this.r.setRenderTarget(null);
    if (this.dead) return;
    this.leaves[0].a.castShadow = true;
    this.stackL.visible = this.stackR.visible = true;
    bendSheet(this.leaves[0].g, 0, 0.05, 0.05, 0.1, 0.5, 1);
    this.drawFull();
    this.dropMirror();
    this.stale = true;
    this.wake();
  }

  /** First upright photo wears the cover best. */
  private coverIndex() {
    const n = Math.min(this.images.length, 6);
    for (let i = 0; i < n; i++) {
      const a = known(this.images[i]).aspect;
      if (a != null && a < 0.95) return i;
    }
    return this.images.length ? 0 : -1;
  }

  private leaf(i: number): Leaf {
    let l = this.leaves[i];
    if (l) return l;
    const like = this.leaves[0];
    const g = sheet();
    const make = (geo: THREE.BufferGeometry, side: "front" | "back") => {
      const o = new THREE.Mesh(geo, pageMaterial(side));
      const kin = like?.[side === "front" ? "a" : "b"].material.map;
      if (kin) { o.material.map?.dispose(); o.material.map = kin; }
      o.receiveShadow = true;
      o.frustumCulled = false;
      o.visible = false;
      this.root.add(o);
      return o;
    };
    l = { g, a: make(g.front, "front"), b: make(g.back, "back") };
    this.leaves[i] = l;
    return l;
  }

  private get total() {
    return this.laidOut && this.store ? this.store.count / 2 : estimateLeaves(this.images.length);
  }

  /** Measure the photos, set the pages, get the first ones ready. */
  private async typeset() {
    if (this.laidOut) return;
    await Promise.all([measureAll(this.images, 3500, () => !this.dead), loadBookFont()]);
    if (this.dead || this.laidOut) return;
    const metas: ImageMeta[] = this.images.map(known);
    const usable = this.images.flatMap((im, i) => (failed.has(im.path) ? [] : [i]));
    const phone = Math.min(innerWidth, innerHeight) < 600;
    const tall = innerHeight * Math.min(devicePixelRatio, 2);
    this.store = new PageStore(
      this.r,
      this.images,
      { lowWidth: 432, highWidth: phone ? 1080 : tall > 1500 ? 1728 : 1440, lowMax: 26, highMax: phone ? 5 : 8 },
      () => this.wake(),
    );
    this.store.metas = metas;
    this.store.layout = layoutBook(this.person, metas, usable, this.labels);
    this.laidOut = true;
    metas.forEach((m, i) => {
      if (m.thumb || failed.has(this.images[i].path)) return;
      void measure(this.images[i]).then((late) => {
        if (this.dead || late.broken || !this.store) return;
        metas[i] = late;
        this.store.refresh(i);
      });
    });
    this.focusPages();
  }

  private focusPages() {
    const s = this.store;
    if (!s) return;
    const k = this.k;
    s.want([2 * k, 2 * k - 1, 2 * k + 1, 2 * k + 2, 2 * k - 2, 2 * k - 3, 2 * k + 3, 2 * k + 4]);
  }

  /* ------------------------------------------------------------ cover mode */

  attachCover(c: CoverHandle | null) {
    this.cover = c;
    this.stale = true;
    if (c && this.mode === "cover") this.wake();
  }

  hover(on: boolean) {
    if (this.hovering === on) return;
    this.hovering = on;
    if (on) void measureAll(this.images, 8000, () => !this.dead);
    this.wake();
  }

  /** Nothing moving and nobody pointing at it: the GPU side can be thrown away. */
  get idle() {
    return this.mode === "cover" && !this.hovering && !this.raf;
  }

  /* ------------------------------------------------------------ full screen */

  async enter(host: HTMLElement) {
    await this.ready;
    if (this.dead) return;
    this.mode = "full";
    this.stale = true;
    this.still = prefersReducedMotion();
    host.appendChild(this.canvas);
    Object.assign(this.canvas.style, { position: "absolute", inset: "0", width: "100%", height: "100%", display: "block", touchAction: "none" });
    this.resize();
    this.g = this.still || !this.cover ? 1 : 0;
    this.gT = 1;
    this.lamp = this.g;
    this.speed = 1;
    this.k = this.left = 0;
    this.movers = [];
    this.sideT = this.side = 1;
    this.zoom = { s: 1, x: 0, y: 0 };
    this.zoomT = { s: 1, x: 0, y: 0 };
    this.wake();
    // Paint the book in its new canvas before the old picture goes away.
    if (this.cover) requestAnimationFrame(() => this.cover?.show(false));
    await this.typeset();
    if (this.dead || this.closing) return;
    this.store?.warm([0]);
    this.open.t = 1;
    if (this.still) {
      this.open.set(1);
      this.left = this.k = Math.min(1, this.total - 1);
      this.side = this.sideT = this.firstSide();
      this.focusPages();
    } else {
      this.goTo(1, 0.2);
      this.sideT = this.firstSide();
    }
    this.wake();
  }

  /** On a phone start on whichever page of the first spread carries the photo. */
  private firstSide() {
    if (!this.single) return 1;
    const has = this.store?.layout?.pages[2 * this.k - 1]?.items.some((i) => i.kind === "image");
    return has ? 0 : 1;
  }

  leave(): Promise<void> {
    if (this.closing || this.mode !== "full") return Promise.resolve();
    return new Promise((done) => {
      this.closing = done;
      this.drag = this.pan = this.swipe = null;
      if (this.still || !this.cover) { this.land(); return; }
      this.speed = 2.9;
      this.from = this.coverLens();
      this.goTo(0, 0, 3);
      this.open.t = 0;
      this.gT = 0;
      this.zoomT = { s: 1, x: 0, y: 0 };
      this.sideT = 1;
      this.emit();
      this.wake();
    });
  }

  /** Taken off the page without ceremony (navigation, unmount). */
  leaveNow() {
    if (this.mode === "full") this.land();
  }

  /** Last frame: identical to the snapshot in the page, then hand over. */
  private land() {
    const done = this.closing;
    this.closing = null;
    this.g = 0;
    this.k = this.left = 0;
    this.movers = [];
    this.open.set(0);
    this.zoom = { s: 1, x: 0, y: 0 };
    this.mode = "cover";
    this.hovering = false;
    this.speed = 1;
    this.stale = true;
    this.store?.dispose();
    this.store = null;
    this.laidOut = false;
    this.dropMirror();
    if (this.cover) {
      this.drawCover();
      this.cover.show(true);
    }
    done?.();
  }

  private dropMirror() {
    this.refl?.dispose();
    this.refl = null;
    this.desk.u.uRefl.value = null;
  }

  resize() {
    if (this.mode !== "full") return;
    this.W = innerWidth;
    this.H = innerHeight;
    this.dpr = Math.max(1, Math.min(devicePixelRatio, 2, Math.sqrt(5.6e6 / (this.W * this.H))));
    this.r.setPixelRatio(this.dpr);
    this.r.setSize(this.W, this.H, false);
    this.single = this.W / this.H < 0.95;
    if (!this.single) this.side = this.sideT = 1;
    this.refl?.dispose();
    this.refl = mirrorTarget(Math.ceil(this.W / 2), Math.ceil(this.H / 2));
    this.desk.u.uRefl.value = this.refl.texture;
    if (this.cover) this.from = this.coverLens();
    this.wake();
  }

  /* ------------------------------------------------------------ lens */

  private coverLens(): Lens {
    const r = this.cover?.rect() ?? { x: this.W * 0.35, y: this.H * 0.25, w: this.W * 0.3, h: this.H * 0.5 };
    return { s: (r.w / COVER_WIDTH) * (1 - this.thick / DIST), x: r.x + r.w / 2, y: r.y + r.h / 2 };
  }

  private fullLens(): Lens {
    const { W, H } = this;
    if (this.single) {
      const s = Math.min((W * 0.945) / (PW + 0.02), (H * 0.74) / (COVER_DEPTH * Math.sin(TILT)));
      return { s, x: W / 2 + (0.5 - this.side) * PW * s * smooth(this.open.x), y: H * 0.475 };
    }
    const s = Math.min((W * 0.93) / (COVER_WIDTH * 2 + this.thick), (H * 0.835) / (COVER_DEPTH * Math.sin(TILT)));
    return { s, x: W / 2, y: H * 0.473 };
  }

  private lens(): Lens {
    if (this.mode === "cover") {
      const c = this.cover;
      const r = c?.rect();
      if (!r) return this.from;
      const l = this.coverLens();
      const b = this.coverBox(r);
      return { s: l.s, x: l.x - b.x, y: l.y - b.y };
    }
    const b = this.fullLens();
    const f = { s: b.s * this.zoom.s, x: (b.x - this.W / 2) * this.zoom.s + this.W / 2 + this.zoom.x, y: (b.y - this.H / 2) * this.zoom.s + this.H / 2 + this.zoom.y };
    if (this.g >= 1) return f;
    const a = this.from;
    return { s: Math.exp(lerp(Math.log(a.s), Math.log(f.s), this.g)), x: lerp(a.x, f.x, this.g), y: lerp(a.y, f.y, this.g) };
  }

  /** Off-axis projection: the world origin lands on pixel (x, y), one unit is s pixels. */
  private project(l: Lens, w: number, h: number) {
    const f = l.s * DIST;
    const n = this.cam.near;
    for (const c of [this.cam, this.mirror]) {
      // The mirrored camera keeps its right hand but sees the picture upside down.
      const y = c === this.mirror ? h - l.y : l.y;
      c.projectionMatrix.makePerspective((-l.x / f) * n, ((w - l.x) / f) * n, (y / f) * n, (-(h - y) / f) * n, n, c.far);
      c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
    }
  }

  /* ------------------------------------------------------------ turning */

  goTo(k: number, delay = 0, maxGroups = 7) {
    const N = this.total;
    k = clamp(Math.round(k), 0, N);
    if (!this.laidOut) return;
    const from = this.k;
    this.k = k;
    if (this.still) {
      if (from === k) return;
      this.cut();
      this.movers = [];
      this.left = k;
      this.changed();
      return;
    }
    // Split a bundle that the target falls inside of.
    this.movers = this.movers.flatMap((m) => {
      if (m.held || !(m.lo < k && k <= m.hi)) return [m];
      const twin: Mover = { ...m, s: Object.assign(new Spring(m.s.x, m.s.k, m.s.c), { v: m.s.v }), lo: k };
      return [{ ...m, hi: k - 1 }, twin];
    });
    for (const m of this.movers) if (!m.held) { m.s.t = m.lo < k ? 1 : 0; m.hint = false; }
    const end = this.movers.length ? this.movers[this.movers.length - 1].hi + 1 : this.left;
    const bundle = (a: number, b: number) => {
      const n = b - a;
      const groups = Math.min(n, maxGroups);
      return Array.from({ length: groups }, (_, i) => [a + Math.floor((n * i) / groups), a + Math.floor((n * (i + 1)) / groups) - 1]);
    };
    const add = (lo: number, hi: number, x: number, wait: number): Mover => {
      const s = new Spring(x, 40, 11.2);
      s.t = 1 - x;
      return { lo, hi, s, delay: wait, twist: 1, held: false, hint: false };
    };
    if (k > end) bundle(end, k).forEach(([a, b], i) => this.movers.push(add(a, b, 0, delay + i * 0.055)));
    if (k < this.left) {
      const g = bundle(k, this.left);
      g.reverse().forEach(([a, b], i) => this.movers.unshift(add(a, b, 1, delay + i * (this.closing ? 0.02 : 0.055))));
      this.left = k;
    }
    this.changed();
  }

  /** Hand the current picture out so it can fade over the next one. */
  private cut() {
    if (this.mode !== "full" || !this.onCut) return;
    this.drawFull();
    this.onCut(this.canvas);
  }

  private changed() {
    this.focusPages();
    this.emit();
    this.wake();
  }

  next() {
    if (!this.laidOut || this.closing) return;
    if (this.single && this.sideT < 0.5 && this.k < this.total) { this.cutSide(1); return; }
    if (this.k >= this.total) return;
    if (this.single) this.sideT = 0;
    this.goTo(this.k + 1);
    if (this.still) this.side = this.sideT;
  }

  prev() {
    if (!this.laidOut || this.closing) return;
    if (this.single && this.sideT > 0.5 && this.k > 0) { this.cutSide(0); return; }
    if (this.k <= 0) return;
    if (this.single) this.sideT = 1;
    this.goTo(this.k - 1);
    if (this.still) this.side = this.sideT;
  }

  private cutSide(side: number) {
    if (this.still) { this.cut(); this.side = side; }
    this.sideT = side;
    this.emit();
    this.wake();
  }

  home() {
    if (!this.laidOut) return;
    this.sideT = 1;
    this.goTo(0);
  }

  end() {
    if (!this.laidOut) return;
    this.sideT = 0;
    this.goTo(this.total);
  }

  showImage(index: number) {
    const k = this.store?.layout?.spreadOf[index];
    if (!k) return;
    if (this.single) {
      const onLeft = this.store?.layout?.pages[2 * k - 1]?.items.some((i) => i.kind === "image" && i.index === index);
      this.sideT = onLeft ? 0 : 1;
    }
    if (k !== this.k) this.goTo(k);
    else this.emit();
    this.wake();
  }

  /* ------------------------------------------------------------ pointer */

  private at(px: number, py: number) {
    this.ray.setFromCamera(new THREE.Vector2((px / this.W) * 2 - 1, 1 - (py / this.H) * 2), this.cam);
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -this.thick * 0.62);
    const p = this.ray.ray.intersectPlane(plane, new THREE.Vector3());
    if (!p) return null;
    return { x: p.x - this.root.position.x - this.x0(), z: p.z - this.root.position.z };
  }

  hit(px: number, py: number): Hit {
    const p = this.at(px, py);
    const dir: 1 | -1 = (p?.x ?? px - this.W / 2) >= 0 ? 1 : -1;
    if (!p || this.open.x < 0.9 || Math.abs(p.x) > PW + 0.06 || Math.abs(p.z) > PH / 2 + 0.05) return { kind: "desk", dir };
    const u = clamp(Math.abs(p.x) / PW);
    const v = clamp(p.z / PH + 0.5);
    const can = dir > 0 ? this.k < this.total : this.k > 0;
    if (u > 0.78 && can && this.zoomT.s < 1.05) return { kind: "turn", dir, v };
    const page = dir > 0 ? 2 * this.k : 2 * this.k - 1;
    const X = (dir > 0 ? u : 1 - u) * PAGE_W;
    const Y = v * PAGE_H;
    const items = this.store?.layout?.pages[page]?.items ?? [];
    for (const it of items)
      if (it.kind === "image" && X >= it.x && X <= it.x + it.w && Y >= it.y && Y <= it.y + it.h) return { kind: "photo", index: it.index, dir, v };
    return { kind: "page", dir, v };
  }

  /** Raise the page edge a little to show it can be turned. */
  hint(h: Hit | null) {
    if (this.still || this.drag) return;
    const on = h?.kind === "turn" ? h : null;
    let hot: Mover | null = null;
    if (on) {
      const idx = on.dir > 0 ? this.k : this.k - 1;
      hot = this.grab(idx, on.dir, on.v);
      if (hot) {
        hot.hint = true;
        hot.s.t = on.dir > 0 ? 0.075 : 0.925;
      }
    }
    for (const m of this.movers) if (m.hint && m !== hot) { m.hint = false; m.s.t = m.lo < this.k ? 1 : 0; }
    this.wake();
  }

  /** The mover for a sheet, creating one if the sheet is at rest. */
  private grab(index: number, dir: 1 | -1, v: number): Mover | null {
    if (index < 0 || index >= this.total) return null;
    let m = this.movers.find((q) => q.lo <= index && index <= q.hi);
    if (!m) {
      const x = dir > 0 ? 0 : 1;
      m = { lo: index, hi: index, s: new Spring(x, 40, 11.2), delay: 0, twist: 0, held: false, hint: false };
      if (dir > 0) this.movers.push(m);
      else { this.movers.unshift(m); this.left = index; }
    }
    const idle = m.s.x < 0.09 || m.s.x > 0.91;
    if (idle) m.twist = clamp((v - 0.5) * 3.2, -1.3, 1.3);
    return m;
  }

  down(px: number, py: number): Hit {
    const h = this.hit(px, py);
    if (this.zoomT.s > 1.02) {
      this.pan = { x: px, y: py, zx: this.zoomT.x, zy: this.zoomT.y };
      return h;
    }
    if (this.single) this.swipe = { x: px, side: this.side };
    if (h.kind !== "desk" && !this.still && !this.single) this.lift(h.dir, h.v, px, py);
    return h;
  }

  private lift(dir: 1 | -1, v: number, px: number, py: number) {
    const m = this.grab(dir > 0 ? this.k : this.k - 1, dir, v);
    const p = this.at(px, py);
    if (!m || !p) return;
    this.drag = { m, startX: p.x, startT: m.s.x, to: m.s.x, side: this.side };
  }

  move(px: number, py: number, dx: number) {
    if (this.pan) {
      this.zoomT.x = this.pan.zx + px - this.pan.x;
      this.zoomT.y = this.pan.zy + py - this.pan.y;
      this.clampPan();
      this.zoom.x = this.zoomT.x;
      this.zoom.y = this.zoomT.y;
      this.wake();
      return;
    }
    if (this.swipe && !this.drag && !this.still) {
      // Phone: swiping either slides to the facing page or picks up the sheet.
      const goes = dx < 0 ? 1 : -1;
      const slides = goes > 0 ? this.swipe.side < 0.5 : this.swipe.side > 0.5;
      if (slides && this.k > 0 && (goes < 0 || this.k <= this.total)) {
        this.side = this.sideT = clamp(this.swipe.side - (px - this.swipe.x) / (this.W * 0.96));
        this.wake();
        return;
      }
      if (Math.abs(dx) > 5) {
        const m = this.grab(goes > 0 ? this.k : this.k - 1, goes, 0.7);
        if (m) this.drag = { m, startX: 0, startT: m.s.x, to: m.s.x, side: this.swipe.side };
      }
    }
    const d = this.drag;
    if (!d) return;
    if (this.single) {
      d.to = clamp(d.startT - dx / (this.W * 0.9), 0.001, 0.999);
      this.side = this.sideT = clamp(1 - smooth(d.to));
    } else {
      const p = this.at(px, py);
      if (!p) return;
      const span = d.startT < 0.5 ? d.startX + PW : PW - d.startX;
      d.to = clamp(d.startT + (d.startX - p.x) / Math.max(0.6, span), 0.001, 0.999);
    }
    d.m.held = true;
    d.m.hint = false;
    d.m.delay = 0;
    this.wake();
  }

  /** moved = false means it was a plain click. */
  up(moved: boolean, velocity: number) {
    this.pan = null;
    const d = this.drag;
    const sw = this.swipe;
    this.drag = this.swipe = null;
    if (d && d.m.held) {
      d.m.held = false;
      const flung = Math.abs(velocity) > 0.35;
      const over = flung ? velocity < 0 : d.m.s.x > 0.5;
      const k = over ? d.m.hi + 1 : d.m.lo;
      if (this.single) this.sideT = over ? 0 : 1;
      // goTo reads k; make sure a sheet put back where it was still settles.
      d.m.s.t = over ? 1 : 0;
      this.k = k;
      this.changed();
      return;
    }
    if (sw && moved) {
      const flung = Math.abs(velocity) > 0.3;
      this.sideT = flung ? (velocity < 0 ? 1 : 0) : this.side > 0.5 ? 1 : 0;
      this.emit();
      this.wake();
    }
  }

  zoomAt(px: number, py: number, factor: number) {
    const z = this.zoomT;
    const s = clamp(z.s * factor, 1, 3.2);
    const k = s / z.s;
    // Keep the point under the cursor where it is.
    const cx = px - this.W / 2;
    const cy = py - this.H / 2;
    this.zoomT = { s, x: cx - (cx - z.x) * k, y: cy - (cy - z.y) * k };
    this.clampPan();
    this.emit();
    this.wake();
  }

  resetZoom() {
    this.zoomT = { s: 1, x: 0, y: 0 };
    this.emit();
    this.wake();
  }

  private clampPan() {
    const z = this.zoomT;
    const room = z.s - 1;
    z.x = clamp(z.x, -this.W * 0.5 * room, this.W * 0.5 * room);
    z.y = clamp(z.y, -this.H * 0.5 * room, this.H * 0.5 * room);
  }

  /** Where a printed photo is on screen, plus the box its uncropped original would fill. */
  photoRect(index: number): { seen: PxRect; whole: PxRect } | null {
    const pages = this.store?.layout?.pages;
    if (!pages || this.mode !== "full") return null;
    const box = (page: number, it: ImageItem, dir: 1 | -1): PxRect[] => {
      const nl = this.turned() / this.total;
      const block = this.thick - BOARD * 2;
      const h = block * (dir > 0 ? 1 - nl : nl);
      const pt = (X: number, Y: number) => {
        const u = dir > 0 ? X / PAGE_W : 1 - X / PAGE_W;
        const q = restPoint(this.x0(), h, block, dir, clamp(u));
        const over = (u - clamp(u)) * PW * dir;
        const v = new THREE.Vector3(q.x + over, q.y, (Y / PAGE_H - 0.5) * PH).add(this.root.position).project(this.cam);
        return { x: ((v.x + 1) / 2) * this.W, y: ((1 - v.y) / 2) * this.H };
      };
      const make = (x: number, y: number, w: number, hh: number): PxRect => {
        const m = y + hh / 2;
        const l = pt(x, m).x;
        const r = pt(x + w, m).x;
        const t = pt(x + w / 2, y).y;
        const b = pt(x + w / 2, y + hh).y;
        return { x: l, y: t, w: r - l, h: b - t };
      };
      const W = it.w / it.sw;
      const H = it.h / it.sh;
      return [make(it.x, it.y, it.w, it.h), make(it.x - it.sx * W, it.y - it.sy * H, W, H)];
    };
    for (const [page, dir] of [[2 * this.k, 1], [2 * this.k - 1, -1]] as const) {
      const it = pages[page]?.items.find((i): i is ImageItem => i.kind === "image" && i.index === index);
      if (it) { const [seen, whole] = box(page, it, dir); return { seen, whole }; }
    }
    return null;
  }

  private visibleImages(): number[] {
    const pages = this.store?.layout?.pages;
    if (!pages) return [];
    const on = (p: number) => (pages[p]?.items ?? []).flatMap((i) => (i.kind === "image" ? [i.index] : []));
    const l = on(2 * this.k - 1);
    const r = on(2 * this.k);
    const both = this.single ? (this.sideT < 0.5 ? [...l, ...r] : [...r, ...l]) : [...l, ...r];
    return [...new Set(both)];
  }

  private emit() {
    const N = this.total;
    const s: BookState = {
      ready: this.laidOut,
      closing: !!this.closing,
      spread: this.k,
      total: N,
      zoomed: this.zoomT.s > 1.02,
      single: this.single,
      canPrev: this.laidOut && this.k > 0,
      canNext: this.laidOut && this.k < N,
      images: this.visibleImages(),
    };
    const key = JSON.stringify(s);
    if (key === this.stateKey) return;
    this.stateKey = key;
    this.onState?.(s);
  }

  /* ------------------------------------------------------------ frame */

  private x0() {
    return -this.thick * 0.5 * smooth(this.open.x);
  }

  private turned() {
    let n = this.left;
    for (const m of this.movers) n += (m.hi - m.lo + 1) * clamp(m.s.x);
    return n;
  }

  /** Put every part of the book where the current state says. */
  private pose() {
    const o = clamp(this.open.x);
    const T = BOARD;
    const HT = this.thick;
    const ps = (Math.PI / 2) * (1 + smooth(o * 1.15));
    this.spine.position.set(0, T / 2, 0);
    this.spine.rotation.z = ps;
    this.lid.position.set(Math.cos(ps) * HT, T / 2 + Math.sin(ps) * (HT - T), 0);
    this.lid.rotation.z = Math.PI * o;
    const so = smooth(o);
    this.root.position.set(lerp(-COVER_WIDTH / 2, HT / 2, so), 0, 0);

    const live = this.laidOut && this.mode === "full" && o > 0.015;
    this.closed.visible = !live;
    this.stackL.visible = this.stackR.visible = false;
    for (const l of this.leaves) l.a.visible = l.b.visible = false;
    if (live && this.store) {
      const N = this.total;
      const block = HT - T * 2;
      const x0 = this.x0();
      const nl = this.turned();
      const hR = block * (1 - nl / N);
      const hL = block * (nl / N);
      const right = this.movers.length ? this.movers[this.movers.length - 1].hi + 1 : this.left;
      const rows: { lo: number; hi: number; t: number; twist: number; a: boolean; b: boolean }[] = [];
      if (this.left > 0) rows.push({ lo: this.left - 1, hi: this.left - 1, t: 1, twist: 0, a: false, b: true });
      for (const m of this.movers) rows.push({ lo: m.lo, hi: m.hi, t: clamp(m.s.x), twist: m.twist, a: true, b: true });
      if (right < N) rows.push({ lo: right, hi: right, t: 0, twist: 0, a: true, b: false });
      const n = rows.length;
      rows.forEach((q, i) => {
        const l = this.leaf(i);
        // A hair between resting sheets keeps the right one on top.
        bendSheet(l.g, x0, hR + 0.0009 * (n - i), hL + 0.0009 * (i + 1), block, q.t, q.twist);
        const put = (m: Leaf["a"], page: number, on: boolean) => {
          const tex = on ? this.store?.get(page) ?? null : null;
          m.visible = !!tex;
          if (!tex) return;
          m.material.map = tex;
        };
        put(l.a, q.lo * 2, q.a);
        put(l.b, q.hi * 2 + 1, q.b);
        l.a.castShadow = q.t > 0.002 && q.t < 0.998;
      });
      // A stack is only edges; without a sheet lying on it there is nothing to show.
      this.stackR.visible = hR > 0.003 && right < N;
      this.stackL.visible = hL > 0.003 && this.left > 0;
      if (this.stackR.visible) shapeStack(this.stackR.geometry, x0, hR, block, 1);
      if (this.stackL.visible) shapeStack(this.stackL.geometry, x0, hL, block, -1);
    }

    // What the table needs to know: footprint of the boards, colour of the pages.
    const u = this.desk.u;
    const l = lerp(-COVER_WIDTH / 2, -COVER_WIDTH - HT / 2, smooth((o - 0.5) * 2));
    const r = lerp(COVER_WIDTH / 2, COVER_WIDTH + HT / 2, so);
    u.uFoot.value.set((l + r) / 2, 0, (r - l) / 2, COVER_DEPTH / 2);
    this.glow(u.uLeft.value, 2 * this.k - 1, smooth((o - 0.5) * 2));
    this.glow(u.uRight.value, 2 * this.k, so);
  }

  private glowT = new THREE.Color();
  private glow(c: THREE.Color, page: number, k: number) {
    const spec = this.store?.layout?.pages[page];
    const t = this.glowT.setRGB(0, 0, 0);
    if (spec) {
      if (spec.ground.kind === "paper") t.setRGB(0.55, 0.56, 0.58);
      const im = spec.items.find((i): i is ImageItem => i.kind === "image");
      if (im && spec.ground.kind !== "tone") {
        const a = this.store?.metas[im.index].avg ?? [0, 0, 0];
        const area = clamp((im.w * im.h) / (PAGE_W * PAGE_H));
        t.lerp(new THREE.Color().setRGB(a[0] / 255, a[1] / 255, a[2] / 255, THREE.SRGBColorSpace), area);
      }
    }
    c.lerp(t.multiplyScalar(k), this.still ? 1 : 0.16);
  }

  /** Ask for frames; the loop stops by itself once everything has settled. */
  wake() {
    if (this.dead || this.raf) return;
    this.last = 0;
    this.raf = requestAnimationFrame(this.frame);
  }

  private frame = (ms: number) => {
    this.raf = 0;
    if (this.dead || !this.spine) return;
    const dt = this.last ? clamp((ms - this.last) / 1000, 0.001, 0.034) : 1 / 90;
    this.last = ms;
    let busy = this.step(dt);
    this.pose();
    if (this.mode === "cover") {
      if (this.cover) this.drawCover();
    } else {
      this.drawFull();
      this.frames++;
      const settled = !this.movers.length && this.g === this.gT;
      if (this.store) {
        // Sharp pages go up one per frame; the open spread first even mid-turn.
        const uploaded = this.store.flush();
        const k = this.k;
        const warmed = !uploaded && settled && this.store.warm([2 * k + 3, 2 * k + 4, 2 * k - 3, 2 * k - 4, 2 * k + 5, 2 * k + 6, 2 * k + 7, 2 * k + 8, 2 * k - 5, 2 * k - 6]);
        busy = busy || uploaded || warmed || this.store.pending;
      }
      if (this.closing && this.g <= 0.0015 && this.open.x < 0.004) { this.land(); return; }
    }
    if (busy) this.raf = requestAnimationFrame(this.frame);
  };

  private step(dt: number): boolean {
    let busy = false;
    if (this.mode === "cover") {
      this.open.t = this.hovering ? 0.075 : 0;
      this.open.step(dt, 1.5);
      return !this.open.resting;
    }
    for (const m of this.movers) {
      if (m.held && this.drag) {
        const was = m.s.x;
        m.s.x = damp(was, this.drag.to, 0.032, dt);
        m.s.v = (m.s.x - was) / dt;
        busy = busy || Math.abs(m.s.x - this.drag.to) > 0.0004;
        continue;
      }
      if (m.delay > 0) {
        m.delay -= dt;
        // The first sheet follows the lid down, never through it.
        if (this.open.t === 1 && this.open.x < 0.86) m.delay = Math.max(m.delay, 0.01);
        busy = true;
        continue;
      }
      if (!m.s.resting) { m.s.step(dt, this.speed); busy = true; }
    }
    if (!this.open.resting) { this.open.step(dt, this.speed); busy = true; }
    // The lid closes behind the pages, never through them.
    if (this.open.t === 0) {
      const floor = this.left > 0 ? 1 : this.movers.reduce((a, m) => Math.max(a, m.s.x + 0.05 * Math.min(1, m.s.x * 8)), 0);
      if (this.open.x < floor) { this.open.x = Math.min(1, floor); this.open.v = Math.min(this.open.v, 0); }
    }
    // Sheets that have landed next to the resting ones join them.
    while (this.movers.length) {
      const m = this.movers[0];
      if (m.held || m.delay > 0 || m.hint || m.s.t !== 1 || !m.s.resting) break;
      this.left = m.hi + 1;
      this.movers.shift();
      busy = true;
    }
    while (this.movers.length) {
      const m = this.movers[this.movers.length - 1];
      if (m.held || m.delay > 0 || m.hint || m.s.t !== 0 || !m.s.resting) break;
      this.movers.pop();
      busy = true;
    }

    if (this.g !== this.gT) {
      // Fast start, and no endless creeping at the end.
      const next = damp(this.g, this.gT, this.gT ? 0.1 : 0.085, dt);
      const least = 0.45 * dt;
      this.g = Math.abs(this.gT - this.g) <= least ? this.gT : this.gT > this.g ? Math.max(next, this.g + least) : Math.min(next, this.g - least);
      busy = true;
    }
    const lit = this.gT && this.g > 0.25 ? 1 : this.gT ? 0 : this.g * 0.6;
    if (this.lamp !== lit) {
      this.lamp = damp(this.lamp, lit, this.gT ? 0.2 : 0.05, dt);
      if (Math.abs(this.lamp - lit) < 0.002) this.lamp = lit;
      busy = true;
    }
    if (this.side !== this.sideT && !this.drag && !this.swipe) {
      this.side = damp(this.side, this.sideT, 0.1, dt);
      if (Math.abs(this.side - this.sideT) < 0.001) this.side = this.sideT;
      busy = true;
    }
    const z = this.zoom;
    const t = this.zoomT;
    if (z.s !== t.s || z.x !== t.x || z.y !== t.y) {
      for (const k of ["s", "x", "y"] as const) z[k] = damp(z[k], t[k], this.closing ? 0.05 : 0.08, dt);
      if (Math.abs(z.s - t.s) < 0.0006 && Math.hypot(z.x - t.x, z.y - t.y) < 0.15) this.zoom = { ...t };
      busy = true;
    }
    return busy;
  }

  /** Snapshot area on whole CSS and device pixels at once, so it lines up with the full-screen picture. */
  private coverBox(r: PxRect): PxRect {
    const d = Math.min(devicePixelRatio, 2);
    let step = 1;
    while (step < 8 && Math.abs(step * d - Math.round(step * d)) > 0.001) step++;
    const down = (v: number) => Math.floor(v / step) * step;
    const x = down(r.x - r.w * COVER_PAD.x);
    const y = down(r.y - r.h * COVER_PAD.top);
    return { x, y, w: down(r.w * (1 + 2 * COVER_PAD.x)) + 2 * step, h: down(r.h * (1 + COVER_PAD.top + COVER_PAD.bottom)) + 2 * step };
  }

  private drawCover() {
    const c = this.cover;
    if (!c || !this.spine) return;
    const r = c.rect();
    if (r.w < 4) return;
    if (this.refl) return;
    const { x: left, y: top, w, h } = this.coverBox(r);
    const dpr = Math.min(devicePixelRatio, 2);
    if (this.stale) {
      this.r.setPixelRatio(1);
      this.r.setSize(Math.round(w * dpr), Math.round(h * dpr), false);
      this.stale = false;
    }
    this.pose();
    this.project(this.lens(), w, h);
    this.desk.u.uDesk.value = this.desk.u.uLamp.value = 0;
    this.r.shadowMap.needsUpdate = true;
    this.r.render(this.scene, this.cam);
    const out = c.canvas;
    if (out.width !== this.canvas.width || out.height !== this.canvas.height) {
      out.width = this.canvas.width;
      out.height = this.canvas.height;
    }
    Object.assign(out.style, { left: `${left - r.x}px`, top: `${top - r.y}px`, width: `${w}px`, height: `${h}px` });
    const x = out.getContext("2d");
    x?.clearRect(0, 0, out.width, out.height);
    x?.drawImage(this.canvas, 0, 0);
  }

  private drawFull() {
    this.project(this.lens(), this.W, this.H);
    const u = this.desk.u;
    // The page goes dark first, then the lamp comes up while the cover swings open.
    u.uDesk.value = smooth(clamp(this.g * 1.3));
    u.uLamp.value = this.lamp;
    this.r.shadowMap.needsUpdate = true;
    if (this.refl) {
      u.uReflM.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
        .multiply(this.mirror.projectionMatrix)
        .multiply(this.mirror.matrixWorldInverse);
      this.desk.mesh.visible = false;
      this.r.setRenderTarget(this.refl);
      this.r.clear();
      this.r.render(this.scene, this.mirror);
      this.r.setRenderTarget(null);
      this.desk.mesh.visible = true;
    }
    this.r.render(this.scene, this.cam);
  }

  stats() {
    return { frames: this.frames, running: !!this.raf, k: this.k, total: this.total, single: this.single, side: this.side, movers: this.movers.length, pages: this.store?.bytes() ?? null, dpr: this.dpr, info: { ...this.r.info.memory, calls: this.r.info.render.calls }, layout: this.store?.layout ?? null };
  }

  dispose() {
    if (this.dead) return;
    this.dead = true;
    cancelAnimationFrame(this.raf);
    this.closing?.();
    this.store?.dispose();
    this.refl?.dispose();
    this.env.dispose();
    this.desk.dispose();
    this.key.shadow.map?.dispose();
    this.scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      (o.geometry as THREE.BufferGeometry).dispose();
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
        for (const v of Object.values(m as Record<string, unknown>)) if (v instanceof THREE.Texture) v.dispose();
        (m as THREE.Material).dispose();
      }
    });
    this.r.dispose();
    this.r.forceContextLoss();
    this.canvas.remove();
  }
}
