import { DOMAINS, KINDS, type DomainId } from "../domains";
import { onGlassChange } from "../glass-registry";
import { Drop, type DropTarget } from "./drop";
import { GlassBodies } from "./glass-bodies";
import { Timeline, type TimelineContext, type TimelineOptions } from "./marks";
import { clamp, lerp, mixRect, smoothstep, Spring, unit, type Rect } from "./math";
import type { Plate } from "./plate";
import { GlassFrame, NO_VEIL, Renderer, SRC_POSTER, SRC_WIDE, type BoxLayers, type CardDraw, type Lamp, type TileQuad } from "./renderer";
import { Scenes, type SceneText, type SwitchKind } from "./scenes";
import { Tile, TileField } from "./tile-field";
import { breath, TIER_LOOKS, tierIndex, TOP_TIER } from "./tiers";
import { readView, sleeveBox } from "./view";
import type { HoverInfo, StageItem, StageScene, StageSnapshot, StageStatus, StageView, WallSource } from "./types";

const MAX_PIXELS = 9.5e6;
const SCENE_POSTER_SCALE = 1.42;
/** Corners of a picture that stays whole, design px. */
const SLEEVE_RADIUS = 9;
/** Progress of the card up to which the slab rides on it. */
const CARRY = 0.3;

/** A picture on a detail page that the engine draws and can lift onto the slab. */
export interface SceneTile {
  el: HTMLElement;
  item: StageItem;
  /** Clip to this scroller. */
  clip?: HTMLElement | null;
  /** Slab size relative to the tile; default 1.42 for posters, 1.1 for landscape. */
  scale?: number;
}

interface LiveSceneTile extends SceneTile {
  tile: Tile;
  rect: Rect | null;
}

interface Dock {
  key: string;
  item: StageItem;
  tile: Tile;
  rect: Rect;
  small: boolean;
  index: number;
}

export interface WallAttachment {
  scroller: HTMLElement;
  /** Follows the slab; its `[data-slab-button]` children become raised glass buttons. */
  slab: HTMLElement;
}

interface Pointer {
  x: number;
  y: number;
  in: boolean;
  speed: number;
  t: number;
  target: Element | null;
}

/** A dialog or menu is up. The navigation panel stays in the document while closed, marked hidden. */
export const modalOpen = () =>
  [...document.querySelectorAll("[role=dialog], [role=menu]")].some((e) => !e.closest("[data-glass-hidden], [inert], [aria-hidden=true]"));

const toRect = (r: DOMRect): Rect => ({ x: r.x, y: r.y, w: r.width, h: r.height });
const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Owns the canvas: the wall, the picture behind detail pages, the card that
 * travels between them and every piece of glass on top. One instance, alive
 * for the whole session; React talks to it through `useLiquidStage()`.
 */
export class StageEngine {
  private renderer: Renderer | null = null;
  /** Emptied but compiled: reused when the stage wakes up again. */
  private parked: Renderer | null = null;
  private bootId = 0;
  private field: TileField | null = null;
  private scenes: Scenes | null = null;
  private readonly bodies = new GlassBodies();
  private readonly drop = new Drop();
  readonly timeline: Timeline;
  private readonly glass = new GlassFrame();

  private canvas: HTMLCanvasElement | null = null;
  private status: StageStatus = "off";
  private wanted = false;
  private view: StageView = "none";
  private still = false;
  private font = "sans-serif";

  private W = 1;
  private H = 1;
  private dpr = 1;
  private rem = 16;

  // wall
  private source: WallSource | null = null;
  private wall: WallAttachment | null = null;
  private slabButtons: { x: number; y: number; w: number; h: number }[] = [];
  private savedScroll = 0;
  private scrollV = 0;
  private scrollDir = 1;
  private scrollTo: Spring | null = null;
  private wallDirty = true;
  private wallAt = 0;
  private wallQuads: TileQuad[] = [];
  private headQuads: TileQuad[] = [];
  private cases: BoxLayers | null = null;
  /** Box on the shelf that is pointed at. */
  private boxed: Tile | null = null;
  private selected = -1;
  private keyed = false;
  /** The slab was on the tile when it was opened: let it ride the card's first moments. */
  private carry = false;

  // wall ⇄ picture
  private readonly flood = unit(0, 220, 1);
  private home: Rect = { x: 0, y: 0, w: 1, h: 1 };
  private land: Tile | null = null;
  private solo = false; // no tile to grow from / shrink into: fade instead
  private cardFace: { layer: number; source: number; aspect: number } = { layer: -1, source: 0, aspect: 2 / 3 };
  private domain: DomainId | null = null;

  // pages that keep the picture whole
  private sleeveEl: HTMLElement | null = null;
  private sleeveAt: Rect | null = null;
  /** The page's own drawing has it; before and after, it flies on its own. */
  private sleeved = false;
  private sleeveOf: HTMLElement | null = null;
  /** How far the tile was lifted when it was opened. */
  private homeUp = 0;
  /** Tile whose picture is in the air. */
  private lent: Tile | null = null;

  // detail page
  private sceneTiles: LiveSceneTile[] = [];
  /** Last time they moved up or down. */
  private tilesMovedAt = -Infinity;
  private focusTile: LiveSceneTile | null = null;
  private readonly underText = new Set<HTMLElement>();
  private progressSubs = new Set<(p: number) => void>();
  private lastProgress = -1;

  // slab
  private dock: Dock | null = null;
  private plate: Plate | null = null;
  private plateKey = "";
  private plateBlank = false;
  private plateIn = 0;
  private ignition = 0;
  private lastRect: Rect | null = null;
  private readonly coat = unit(0, 170, 1);
  private hover: HoverInfo | null = null;
  private stillTimer = 0;

  // light and time
  private readonly lamp: Lamp & { on: boolean } = { x: 0, y: 0, a: 0, on: false };
  private readonly lampA = unit(0, 60, 1);
  private breathT = 0;
  private breathAt = 0;
  private readonly pointer: Pointer = { x: 0, y: 0, in: false, speed: 0, t: 0, target: null };
  private raf = 0;
  private inFrame = false;
  private last = 0;
  private quiet = 0;
  private restTimer = 0;
  private restPending = false;
  private measureUntil = 0;
  private releaseTimer = 0;
  private warmTimer = 0;

  private snapshot: StageSnapshot = { status: "off", view: "none", sceneId: null, sceneReady: false };
  private readonly subs = new Set<() => void>();
  private readonly hoverSubs = new Set<() => void>();
  private cleanup: (() => void)[] = [];

  constructor() {
    this.timeline = new Timeline(() => this.wake());
  }

  // ── React store ────────────────────────────────────────

  readonly subscribe = (cb: () => void) => {
    this.subs.add(cb);
    return () => void this.subs.delete(cb);
  };
  readonly getSnapshot = () => this.snapshot;
  readonly subscribeHover = (cb: () => void) => {
    this.hoverSubs.add(cb);
    return () => void this.hoverSubs.delete(cb);
  };
  readonly getHover = () => this.hover;

  /** 0 = wall, 1 = picture. Called on every frame it changes, outside React. */
  onProgress(cb: (p: number) => void) {
    this.progressSubs.add(cb);
    cb(clamp(this.flood.x));
    return () => void this.progressSubs.delete(cb);
  }

  private publish() {
    const next: StageSnapshot = {
      status: this.status,
      view: this.status === "on" ? this.view : "none",
      sceneId: this.view === "scene" ? (this.scenes?.current?.id ?? null) : null,
      sceneReady: this.status === "on" && this.view === "scene" && this.flood.x > (this.whole ? 0.82 : 0.62) && !this.scenes?.sw, // words wait until a flying cover has passed
    };
    const old = this.snapshot;
    if (next.status === old.status && next.view === old.view && next.sceneId === old.sceneId && next.sceneReady === old.sceneReady) return;
    this.snapshot = next;
    const html = document.documentElement;
    if (this.status === "on" && this.wanted && this.view !== "none") {
      html.dataset.stage = "on";
      html.dataset.stageView = this.view;
    } else {
      delete html.dataset.stage;
      delete html.dataset.stageView;
    }
    this.subs.forEach((f) => f());
  }

  // ── lifecycle ──────────────────────────────────────────

  attach(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const lost = (e: Event) => {
      e.preventDefault();
      this.stop();
      this.dropGpu(true);
      this.setStatus("booting");
    };
    const restored = () => {
      if (this.wanted) void this.boot();
    };
    canvas.addEventListener("webglcontextlost", lost);
    canvas.addEventListener("webglcontextrestored", restored);
    if (this.wanted) void this.boot();
    return () => {
      canvas.removeEventListener("webglcontextlost", lost);
      canvas.removeEventListener("webglcontextrestored", restored);
      this.unlisten();
      this.stop();
      this.dropGpu(false);
      this.canvas = null;
      this.setStatus("off");
    };
  }

  /** On for routes that use the stage. Off: stop at once, give the memory back shortly after. */
  setWanted(on: boolean) {
    if (on === this.wanted) return;
    this.wanted = on;
    clearTimeout(this.releaseTimer);
    if (on) {
      if (this.status === "on") {
        this.listen();
        this.bodies.appearAtOnce();
        this.wallDirty = true;
        this.wake();
        this.publishForced();
      } else void this.boot();
    } else {
      this.unlisten();
      this.stop();
      this.view = "none";
      this.pendingScene = null;
      this.wish = null;
      this.carry = false;
      this.flood.set(0);
      this.land = null;
      this.dock = null;
      this.drop.vanish();
      this.setHover(null);
      if (this.status === "on") this.publishForced();
      this.releaseTimer = window.setTimeout(() => {
        this.dropGpu(false);
        if (this.status === "on") this.setStatus("off");
      }, 1500);
    }
  }

  private publishForced() {
    this.snapshot = { ...this.snapshot, view: this.snapshot.view === "none" ? "wall" : "none" };
    this.publish();
  }

  private setStatus(s: StageStatus) {
    this.status = s;
    this.publish();
  }

  private async boot() {
    const canvas = this.canvas;
    if (!canvas || this.status === "unsupported" || this.renderer) return;
    const id = ++this.bootId; // only the latest attempt may finish
    this.setStatus("booting");
    this.still = reducedMotion();
    const gl = canvas.getContext("webgl2", {
      antialias: false, alpha: false, powerPreference: "high-performance", preserveDrawingBuffer: true,
    });
    if (!gl || new URLSearchParams(location.search).get("stage") === "off") {
      this.setStatus("unsupported");
      return;
    }
    if (gl.isContextLost()) return; // the restore event boots again
    this.measureView();
    // texture size follows the physical width of a tile at this screen size
    const guess = this.W < 640 ? this.W / 3 : ((this.H - 8.4 * this.rem) / 3) * (2 / 3);
    const square = !!this.domain && !!DOMAINS[this.domain].square;
    const tileW = ((square ? undefined : this.source?.layout.tileW) ?? guess) * this.dpr; // square covers have a size of their own
    const posterWidth = tileW <= 205 ? 256 : 384;
    const kept = this.parked;
    const renderer = kept?.canvas === canvas && kept.posterWidth === posterWidth ? kept : new Renderer(canvas, gl, { posterWidth, onArrive: () => this.wake() });
    this.parked = null;
    try {
      await Promise.all([renderer.programs, this.loadFont()]);
    } catch (e) {
      console.error(e);
      if (!gl.isContextLost()) this.setStatus("unsupported");
      return;
    }
    if (id !== this.bootId) return;
    if (!this.wanted || this.canvas !== canvas) {
      renderer.release();
      this.parked = renderer;
      this.setStatus("off");
      return;
    }
    this.renderer = renderer;
    this.field = new TileField(renderer);
    const scenes = new Scenes(renderer);
    if (this.scenes) { // coming back from a lost context
      const keep = this.scenes.current;
      if (keep) scenes.reset(keep);
    }
    this.scenes = scenes;
    this.applySize();
    renderer.setSquare(!!this.domain && !!DOMAINS[this.domain].square);
    renderer.warm(this.glass);
    if (this.source) this.field.setSource(this.source, this.savedScroll, true);
    if (this.pendingScene) {
      const s = this.pendingScene;
      this.pendingScene = null;
      this.view = "none"; // nothing has been shown yet: this is an entrance, not an update
      this.showScene(s);
    }
    this.listen();
    this.bodies.appearAtOnce();
    this.setStatus("on");
    this.wallDirty = true;
    this.wake();
  }

  private async loadFont() {
    this.font = getComputedStyle(document.body).fontFamily || "sans-serif";
    const load = [`660 18px ${this.font}`, `480 14px ${this.font}`].map((f) => document.fonts.load(f, "Aa"));
    await Promise.race([Promise.all(load).catch(() => []), new Promise((r) => setTimeout(r, 1200))]);
  }

  private dropGpu(lost: boolean) {
    const r = this.renderer;
    if (!r) return;
    this.savedScroll = this.field?.scroll ?? this.savedScroll;
    this.renderer = null;
    this.field = null;
    this.plate = null;
    this.plateKey = "";
    this.glass.plate = this.glass.shotTex = null;
    if (!lost) {
      // left on purpose: the page declares its picture afresh when it returns.
      // (After a lost context the scenes are kept, the page is still there.)
      this.scenes?.free();
      this.scenes = null;
      r.release();
      this.parked = r;
    } else {
      r.loader.dispose();
      this.parked = null;
    }
  }

  // ── size ───────────────────────────────────────────────

  private measureView() {
    this.W = innerWidth;
    this.H = innerHeight;
    this.dpr = Math.min(devicePixelRatio || 1, 2);
    if (this.W * this.H * this.dpr ** 2 > MAX_PIXELS) this.dpr = Math.sqrt(MAX_PIXELS / (this.W * this.H));
    this.rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  }

  private applySize() {
    const r = this.renderer;
    if (!r) return;
    r.font = this.font;
    r.resize(this.W, this.H, this.dpr);
    this.configureLabels();
    r.plates.free();
    this.plate = null;
    this.plateKey = "";
    this.glass.plate = null;
    this.scenes?.markDirty();
    this.bodies.invalidate();
    this.wallDirty = true;
  }

  private configureLabels() {
    const w = this.source?.layout.labelW ?? 16 * this.rem;
    this.renderer?.labels.configure(w, 4.6 * this.rem, this.dpr, this.rem, this.font);
    this.renderer?.headings.configure(Math.min(40 * this.rem, this.W), 2.4 * this.rem, this.dpr, this.rem, this.font);
  }

  private resizeTimer = 0;
  private readonly onResize = () => {
    clearTimeout(this.resizeTimer);
    this.resizeTimer = window.setTimeout(() => {
      this.measureView();
      this.applySize();
      this.wake();
    }, 60);
    this.keepMeasuring(200);
  };

  // ── input ──────────────────────────────────────────────

  private listen() {
    if (this.cleanup.length) return;
    const on = <K extends keyof WindowEventMap>(k: K, f: (e: WindowEventMap[K]) => void, o?: AddEventListenerOptions) => {
      window.addEventListener(k, f, o);
      this.cleanup.push(() => window.removeEventListener(k, f, o));
    };
    const p = this.pointer;
    on("pointermove", (e) => {
      if (e.pointerType === "touch") return;
      const now = performance.now();
      const d = Math.max(now - p.t, 4);
      const moved = Math.hypot(e.clientX - p.x, e.clientY - p.y);
      if (p.in && moved < 0.5) return;
      const v = (moved / d) * 1000;
      p.speed = p.in && d < 120 ? lerp(p.speed, v, 0.45) : 0;
      p.x = e.clientX;
      p.y = e.clientY;
      p.t = now;
      p.in = true;
      p.target = e.target as Element;
      this.keyed = false;
      this.focusTile = null;
      this.timeline.select(null);
      this.wake();
    }, { passive: true });
    on("pointerdown", (e) => {
      if (e.pointerType !== "touch" && this.drop.flat.x < 0.5) this.drop.press();
      this.wake();
    }, { passive: true });
    on("wheel", () => {
      this.scrollTo = null;
    }, { passive: true });
    on("touchstart", () => {
      this.scrollTo = null;
      this.pointer.in = false;
    }, { passive: true });
    on("resize", this.onResize);
    on("scroll", () => {
      this.keepMeasuring(120);
    }, { capture: true, passive: true });
    const leave = () => {
      p.in = false;
      p.target = null;
      this.wake();
    };
    document.addEventListener("pointerleave", leave);
    const focus = (e: FocusEvent) => {
      const el = e.target as HTMLElement;
      const t = this.sceneTiles.find((s) => s.el.contains(el));
      if (t && el.matches(":focus-visible")) {
        this.focusTile = t;
        this.keyed = true;
        this.wake();
      }
    };
    document.addEventListener("focusin", focus);
    // anything that may move a registered control
    const moving = () => this.keepMeasuring(420);
    for (const k of ["transitionrun", "transitionend", "animationstart", "animationend"] as const) document.addEventListener(k, moving, true);
    const vis = () => {
      if (!document.hidden) {
        this.breathAt = performance.now();
        this.wake();
      }
    };
    document.addEventListener("visibilitychange", vis);
    const fonts = (e: FontFaceSetLoadEvent) => {
      const own = e.fontfaces.some((f) => this.font.includes(f.family.replace(/["']/g, "")));
      if (!own) return;
      void this.loadFont().then(() => {
        this.applySize();
        this.wake();
      });
    };
    document.fonts.addEventListener("loadingdone", fonts as EventListener);
    // the photo book covers everything while it is open
    const book = new MutationObserver(() => this.wake());
    book.observe(document.documentElement, { attributes: true, attributeFilter: ["data-book"] });
    const offGlass = onGlassChange(() => this.keepMeasuring(60));
    this.cleanup.push(
      () => document.removeEventListener("pointerleave", leave),
      () => document.removeEventListener("focusin", focus),
      () => {
        for (const k of ["transitionrun", "transitionend", "animationstart", "animationend"] as const) document.removeEventListener(k, moving, true);
      },
      () => document.removeEventListener("visibilitychange", vis),
      () => document.fonts.removeEventListener("loadingdone", fonts as EventListener),
      () => book.disconnect(),
      offGlass,
    );
  }

  private unlisten() {
    this.cleanup.forEach((f) => f());
    this.cleanup = [];
  }

  private keepMeasuring(ms: number) {
    this.bodies.invalidate();
    this.measureUntil = Math.max(this.measureUntil, performance.now() + ms);
    this.wake();
  }

  // ── wall API ───────────────────────────────────────────

  /**
   * Show a list. Same `key` = same order, positions are kept; another key =
   * the tiles glide to their new places and the page goes to `scroll`.
   */
  setWall(source: WallSource, scroll = 0) {
    const same = this.source?.key === source.key;
    const y = same ? (this.field?.scroll ?? this.savedScroll) : scroll;
    this.source = source;
    this.savedScroll = y;
    this.configureLabels();
    this.field?.setSource(source, y, this.still);
    if (!same) {
      this.selected = -1;
      this.keyed = false;
      this.scrollTo = null;
      if (this.wall) this.wall.scroller.scrollTop = y;
    }
    if (this.view === "none") this.view = "wall";
    this.wallDirty = true;
    this.publish();
    this.wake();
  }

  /** Entering a domain: a wall that belongs to another one is forgotten. */
  keepWallOf(domain: DomainId | null) {
    if (domain && domain !== this.domain) {
      this.domain = domain;
      this.renderer?.setSquare(!!DOMAINS[domain].square);
    }
    if (!this.source || this.source.domain === domain) return;
    this.source = null;
    this.savedScroll = 0;
    this.selected = -1;
    this.keyed = false;
    this.scrollTo = null;
    this.land = null;
    this.opened = { index: -1, id: "" };
    this.setHover(null);
    this.field?.clear();
    this.wallDirty = true;
    this.wake();
  }

  /** The wall page is on screen. Returns the detach function. */
  attachWall(w: WallAttachment) {
    this.wall = w;
    w.scroller.scrollTop = this.field?.scroll ?? this.savedScroll;
    if (this.view === "none") this.view = "wall";
    this.publish();
    this.wake();
    return () => {
      if (this.wall === w) this.wall = null;
      this.setHover(null);
    };
  }

  get scrollTop() {
    return this.field?.scroll ?? this.savedScroll;
  }

  get wallKey() {
    return this.source?.key ?? null;
  }

  /** Library whose films are up. */
  get wallScope() {
    return this.source?.scope;
  }

  /** Boxes of the buttons on the slab, relative to the slab element. */
  setSlabButtons(list: { x: number; y: number; w: number; h: number }[]) {
    this.slabButtons = list;
    this.wake();
  }

  /** Keyboard selection. Scrolls it into view. */
  select(index: number) {
    const s = this.source;
    if (!s || index >= s.layout.count) return;
    if (index < 0) {
      this.selected = -1;
      this.keyed = false;
      this.wake();
      return;
    }
    this.selected = index;
    this.keyed = true;
    this.reveal(index, true);
    this.wake();
  }

  get selection() {
    return this.selected;
  }

  get isKeyed() {
    return this.keyed;
  }

  private reveal(index: number, smooth: boolean) {
    const s = this.source!;
    const r = s.layout.rect(index);
    const y = this.scrollTo?.target ?? this.scrollTop;
    const pad = 1.6 * this.rem;
    const max = Math.max(0, s.layout.contentHeight - this.H);
    let to = y;
    if (r.y < y + s.layout.top) to = r.y - s.layout.top;
    else if (r.y + r.h > y + this.H - pad) to = r.y + r.h - this.H + pad;
    to = clamp(Math.round(to), 0, max);
    if (to === y) return;
    if (smooth && this.wall && !this.still) {
      this.scrollTo ??= new Spring(this.scrollTop, 190, 1, 0.4);
      this.scrollTo.x = this.scrollTop;
      this.scrollTo.target = to;
    } else this.jumpScroll(to);
  }

  /** Page up / down. */
  scrollPage(dir: 1 | -1) {
    if (!this.source || !this.wall) return;
    const max = Math.max(0, this.source.layout.contentHeight - this.H);
    const from = this.scrollTo?.target ?? this.scrollTop;
    const to = clamp(from + dir * (this.H - this.source.layout.top) * 0.92, 0, max);
    if (this.still) {
      this.jumpScroll(to);
      return;
    }
    this.scrollTo ??= new Spring(this.scrollTop, 120, 1, 0.4);
    this.scrollTo.x = this.scrollTop;
    this.scrollTo.target = to;
    this.wake();
  }

  private jumpScroll(y: number) {
    this.savedScroll = y;
    this.field?.setScroll(y);
    if (this.wall) this.wall.scroller.scrollTop = y;
    this.wallDirty = true;
  }

  // ── moving between wall and picture ────────────────────

  /** Start the card from a wall tile. The page change runs alongside. */
  openFromWall(index: number, scene?: StageScene) {
    const { field, scenes } = this;
    const tile = field?.byIndex(index);
    const item = tile?.item;
    if (!field || !scenes || !tile || !item) return false;
    const s: StageScene = scene ?? { id: item.id, kind: item.kind, still: item.behind ?? item.still, poster: item.poster, blur: item.blur, rating: item.rating };
    if (this.flood.x > 0.02) this.flood.set(0); // still closing the last one: start over from here
    this.selected = index;
    this.opened = { index, id: item.id };
    this.land = null;
    this.sleeveAt = null;
    this.homeUp = clamp(tile.up.x);
    this.solo = false;
    scenes.reset(s);
    this.home = field.screenBox(tile, this.slabRect(tile, false));
    this.cardFace = this.faceOf(item);
    this.carry = !this.still && this.drop.flat.x > 0.5 && this.drop.settled.x > 0.4;
    if (!this.carry) this.drop.vanish();
    this.beginOpen();
    return true;
  }

  private beginOpen() {
    this.view = "scene";
    this.keyed = false;
    this.flood.stiffness = 220;
    this.flood.target = 1;
    this.flood.v = Math.max(this.flood.v, 5);
    if (this.still) this.flood.stiffness = 400;
    this.publish();
    this.wake();
  }

  private faceOf(item: StageItem) {
    const f = this.field!.face(item, performance.now());
    if (item.wide && item.still) return { layer: f.layer, source: SRC_WIDE, aspect: 16 / 9 };
    return { layer: f.layer, source: f.source, aspect: this.renderer!.faceAspect };
  }

  private pendingScene: StageScene | null = null;
  private wish: { id: string; kind: SwitchKind; dir: number; from: Rect | null } | null = null;

  /** A detail page declares its picture. Decides by itself whether that is an update, a switch or an entrance. */
  showScene(scene: StageScene) {
    const { scenes } = this;
    if (!scenes || !this.renderer) {
      this.pendingScene = scene;
      this.view = "scene";
      return;
    }
    if (this.view === "scene" && scenes.current) {
      if (scenes.current.id === scene.id) {
        scenes.update(scene);
        this.wake();
        return;
      }
      const w = this.wish?.id === scene.id ? this.wish : null;
      this.wish = null;
      scenes.go(scene, w?.kind ?? "fade", w?.dir ?? 1, w?.from ?? null);
      this.publish();
      this.wake();
      return;
    }
    const tile = this.view === "wall" ? this.tileOf(scene.id) : null;
    if (tile) {
      this.openFromWall(tile.index, scene);
      return;
    }
    scenes.reset(scene);
    this.sleeveAt = null;
    this.solo = true;
    this.land = null;
    if (this.view === "none" || !this.source) this.flood.set(1); // opened directly: no wall behind it
    this.beginOpen();
  }

  /** Say how the next picture should arrive; the page change that follows calls showScene. */
  travel(scene: StageScene, kind: SwitchKind, dir = 1, from: Rect | null = null) {
    if (!this.scenes || this.view !== "scene") return;
    this.wish = { id: scene.id, kind, dir, from };
    this.showScene(scene);
  }

  /** Tile that was opened last. A film may be on a wall twice (half watched and new). */
  private opened = { index: -1, id: "" };
  private indexOf(id: string): number {
    const s = this.source;
    if (!s) return -1;
    return this.opened.id === id && s.item(this.opened.index)?.id === id ? this.opened.index : s.indexOf(id);
  }

  private tileOf(id: string): Tile | null {
    const { field, source } = this;
    if (!field || !source) return null;
    const i = this.indexOf(id);
    if (i < 0) return null;
    const t = field.byIndex(i);
    if (!t) return null;
    const r = field.screenBox(t);
    return r.y + r.h > source.layout.top * 0.5 && r.y < this.H ? t : null;
  }

  /** Back to the wall: the picture shrinks into its poster. `hold` keeps the slab there afterwards. */
  closeToWall(hold: boolean) {
    const { field, scenes } = this;
    if (this.view !== "scene") return;
    if (!field || !scenes) { // still booting: nothing to animate, just forget the picture
      this.pendingScene = null;
      this.view = "wall";
      this.flood.set(0);
      return;
    }
    scenes.commit();
    scenes.commit();
    const id = scenes.current?.id ?? "";
    this.view = "wall";
    this.sceneTiles.forEach((t) => t.tile.up.set(0));
    let tile = this.tileOf(id);
    if (!tile && this.source) { // stepped to another film meanwhile: bring its row into view
      const i = this.indexOf(id);
      if (i >= 0) {
        this.reveal(i, false);
        tile = this.tileOf(id);
      }
    }
    this.land = tile;
    if (tile) this.opened = { index: tile.index, id };
    if (this.still) this.drop.vanish();
    this.solo = !tile;
    this.keyed = !!tile && hold;
    this.selected = this.keyed ? tile!.index : -1;
    if (tile) {
      if (this.flood.x > 0.5) tile.up.set(this.keyed ? 1 : 0);
      if (tile.item) this.cardFace = this.faceOf(tile.item);
    } else {
      const c = scenes.slots[scenes.base].scene;
      this.cardFace = { layer: c ? scenes.posterLayer(c) : -1, source: SRC_POSTER, aspect: this.renderer!.faceAspect };
      const k = 0.62;
      this.home = { x: (this.W * (1 - k)) / 2, y: (this.H * (1 - k)) / 2, w: this.W * k, h: this.H * k };
      if (c && KINDS[c.kind].sleeve) { // no place on the wall: it shrinks a little where it is
        const b = this.sleeve();
        this.home = { x: b.x + b.w * 0.12, y: b.y + b.h * 0.12, w: b.w * 0.76, h: b.h * 0.76 };
      }
    }
    this.flood.stiffness = this.still ? 400 : 300;
    this.flood.target = 0;
    this.flood.v = Math.min(this.flood.v, -6);
    scenes.scrim.target = 1;
    this.wallDirty = true;
    this.publish();
    this.wake();
  }

  /** 0 = bare picture, 1 = shaded for text. Resolves when it has (nearly) arrived. */
  setScrim(v: number): Promise<void> {
    const s = this.scenes?.scrim;
    if (!s) return Promise.resolve();
    s.target = v;
    this.wake();
    return new Promise((r) => setTimeout(r, this.still ? 0 : 220));
  }

  /** Darken the picture, e.g. while a phone page scrolls over it. 0..1 */
  setDim(v: number) {
    const s = this.scenes?.dim;
    if (!s || s.target === v) return;
    s.target = v;
    this.wake();
  }

  setSceneText(id: string, text: SceneText | null) {
    this.scenes?.setText(id, text);
    this.wake();
  }

  /** Items before and after the current picture in the list it came from. */
  neighbours(): { prev: StageItem | null; next: StageItem | null } {
    const s = this.source;
    const id = this.scenes?.current?.id;
    const i = s && id ? this.indexOf(id) : -1;
    if (!s || i < 0) return { prev: null, next: null };
    const get = (k: number) => {
      if (k < 0 || k >= s.layout.count) return null;
      const item = s.item(k);
      if (item?.box) return null;
      if (!item) s.request(k);
      else if (KINDS[item.kind].sleeve) {
        if (item.poster) this.renderer?.poster(item.poster, 5, true);
      } else this.prefetchStill(item.behind ?? item.still);
      return item;
    };
    return { prev: get(i - 1), next: get(i + 1) };
  }

  prefetchStill(still: string | null) {
    if (still) this.scenes?.prefetch({ still });
  }

  /** Posters that are likely to be shown next. */
  preload(posters: readonly string[]) {
    posters.forEach((p, i) => this.renderer?.poster(p, 6 + i * 0.1));
  }

  setTimeline(o: TimelineOptions | null) {
    this.timeline.set(o);
    this.wake();
  }

  timelineAt(x: number) {
    return this.timeline.at(x, this.bodies);
  }

  addSceneTile(t: SceneTile): () => void {
    const tile = new Tile(t.item.key, -1, t.item);
    tile.alpha.set(1);
    const live: LiveSceneTile = { ...t, tile, rect: null };
    this.sceneTiles.push(live);
    this.scenes?.markDirty();
    this.wake();
    return () => {
      this.sceneTiles = this.sceneTiles.filter((q) => q !== live);
      if (this.focusTile === live) this.focusTile = null;
      this.scenes?.markDirty();
      this.wake();
    };
  }

  /**
   * Page text that lies under the slab: a hole is cut where the glass is, since
   * DOM always paints above the canvas.
   */
  addUnderText(el: HTMLElement): () => void {
    this.underText.add(el);
    this.wake();
    return () => {
      this.underText.delete(el);
      el.style.clipPath = "";
    };
  }

  private cutText() {
    const d = this.drop;
    const on = d.flat.x > 0.5 && d.hx.x > 30 && this.view === "scene";
    for (const el of this.underText) {
      let path = "";
      if (on) {
        const b = el.getBoundingClientRect();
        const l = d.x.x - d.hx.x - b.x;
        const t = d.y.x - d.hy.x - b.y;
        const w = d.hx.x * 2;
        const h = d.hy.x * 2;
        const r = Math.min(Math.max(d.r.x, 0), w / 2, h / 2);
        if (l < b.width && t < b.height && l + w > 0 && t + h > 0)
          path = `path(evenodd, "M-200 -200H${b.width + 200}V${b.height + 200}H-200ZM${l + r} ${t}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}h${2 * r - w}a${r} ${r} 0 0 1 ${-r} ${-r}v${2 * r - h}a${r} ${r} 0 0 1 ${r} ${-r}Z")`;
      }
      if (el.style.clipPath !== path) el.style.clipPath = path;
    }
  }

  /** The page has put the sleeve somewhere (see `sleeveBox` for where it should). */
  setSleeve(el: HTMLElement): () => void {
    this.sleeveEl = el;
    this.scenes?.markDirty();
    this.wake();
    return () => {
      if (this.sleeveEl === el) this.sleeveEl = null;
    };
  }

  /** Where the whole picture rests. Without its page: where that is going to put it, or where it last was. */
  private sleeve(): Rect {
    return (this.sleeveAt ??= sleeveBox(readView()));
  }

  private measureSleeve() {
    const el = this.sleeveEl;
    if (!el || this.view !== "scene" || this.scenes?.sw) return; // meanwhile the page that goes still needs its own
    this.sleeveOf = el;
    const r = toRect(el.getBoundingClientRect());
    const o = this.sleeveAt;
    if (r.w < 2 || (o && o.x === r.x && o.y === r.y && o.w === r.w)) return;
    this.sleeveAt = r;
    this.scenes?.markDirty();
  }

  /** Where a tile (wall or detail page) is right now, for `travel(..., "card", from)`. */
  sceneTileRect(el: HTMLElement): Rect | null {
    const t = this.sceneTiles.find((q) => q.el === el);
    return t?.rect ? mixRect(t.rect, this.sceneSlab(t), clamp(t.tile.up.x)) : null;
  }

  // ── slab geometry ──────────────────────────────────────

  private get u() {
    return this.rem / 16;
  }

  private slabFrom(r: Rect, scale: number, y0: number, y1: number): Rect {
    const w = r.w * scale;
    const h = r.h * scale;
    const m = 0.8 * this.rem;
    const x = clamp(r.x + r.w / 2 - w / 2, m, Math.max(m, this.W - w - m));
    const y = clamp(r.y + r.h / 2 - h / 2, y0, Math.max(y0, y1 - h));
    return { x, y, w, h };
  }

  private slabRect(t: Tile, resting = true): Rect {
    const b = resting ? t.home() : t.box();
    const r = { ...b, y: b.y - this.field!.scroll };
    const top = this.source!.layout.top - 0.1 * this.rem;
    // small tiles grow by a third; ones that are big already only a little
    const scale = t.item?.wide ? 1.12 : lerp(1.34, 1.12, clamp((r.w - 190 * this.u) / (120 * this.u)));
    return this.slabFrom(r, scale, top, this.H - 0.7 * this.rem);
  }

  private sceneSlab(t: LiveSceneTile): Rect {
    return this.slabFrom(t.rect!, t.scale ?? (t.item.wide ? 1.1 : SCENE_POSTER_SCALE), 0, this.H - 0.9 * this.rem);
  }

  // ── what the drop wants ────────────────────────────────

  private aim(ctx: TimelineContext): DropTarget | null {
    const { pointer: p, u, field, source } = this;
    this.dock = null;
    this.boxed = null;
    const free = (x: number, y: number, r: number): DropTarget => ({ x, y, hx: r, hy: r, r, flat: 0 });
    const slab = (r: Rect, radius: number): DropTarget => ({ x: r.x + r.w / 2, y: r.y + r.h / 2, hx: r.w / 2, hy: r.h / 2, r: radius, flat: 1 });
    const control = !this.keyed && p.in && !this.bodies.panelOpen ? this.bodies.hovered(p.target) : null;
    const over = (): DropTarget => {
      const { rect: b, round } = control!;
      const r = round ? Math.min(b.w, b.h) / 2 + 6 * u : b.h / 2 + 10 * u;
      const x = b.w > 9 * this.rem ? clamp(p.x, b.x + r, b.x + b.w - r) : b.x + b.w / 2;
      return { ...free(x, b.y + b.h / 2, r), frost: round ? 0.42 : 0.5 };
    };
    const dockTile = (t: Tile): DropTarget | null => {
      if (!t.item || t.item.box) return null;
      const rect = this.slabRect(t);
      this.dock = { key: t.key, item: t.item, tile: t, rect, small: false, index: t.index };
      return slab(rect, 26 * u);
    };

    if (this.view === "wall") {
      if (!field || !source) return null;
      if (this.land && this.keyed && this.flood.x < CARRY) return dockTile(this.land);
      if (this.flood.x > 0.045) return this.land ? free(this.land.x.target + this.land.w.target / 2, this.land.y.target - field.scroll + this.land.h.target / 2, 0) : free(p.x, p.y, 0);
      if (this.keyed) {
        const t = field.byIndex(this.selected);
        if (t?.item?.box) this.boxed = t;
        return (t && dockTile(t)) ?? free(this.drop.x.target, this.drop.y.target, 0);
      }
      if (control) return over();
      const onSlab = !!p.target && !!this.wall?.slab.contains(p.target);
      const onWall = onSlab || (!!p.target && !!this.wall?.scroller.contains(p.target));
      if (!p.in || !onWall) {
        // resting between tiles keeps nothing lit; leaving the window lets go
        this.selected = -1;
        return free(this.drop.x.target, this.drop.y.target, 0);
      }
      const at = onSlab && this.selected >= 0 ? this.selected : source.layout.hit(p.x, p.y + field.scroll);
      const calm = p.speed < 1100 && this.scrollV < 500;
      if (at >= 0 && (calm || at === this.selected)) {
        const t = field.byIndex(at);
        if (t?.item?.box) { // a box answers by itself: posters lift, the front lights up
          this.boxed = t;
          this.selected = at;
          return free(p.x, p.y, 0);
        }
        const d = t && !t.flight && dockTile(t); // not while it is still flying out of its box
        if (d) {
          this.selected = at;
          return d;
        }
      }
      this.selected = -1;
      return free(p.x, p.y, 50 * u);
    }

    if (this.view === "scene") {
      if (this.flood.x < 0.42 && this.flood.target === 1) return free(this.home.x + this.home.w / 2, this.home.y + this.home.h / 2, 0);
      const mark = this.timeline.target(ctx);
      if (mark) return mark;
      if (control) return over();
      const calm = performance.now() - this.tilesMovedAt > 90; // nothing is lifted while the page scrolls under the pointer
      const t = !calm ? null : this.keyed ? (this.onScreen(this.focusTile) ? this.focusTile : null) : p.in ? this.sceneTiles.find((q) => q.el.contains(p.target)) : null;
      if (t?.rect && t.tile.item) {
        const rect = this.sceneSlab(t);
        this.dock = { key: t.item.key, item: t.item, tile: t.tile, rect, small: true, index: -1 };
        return slab(rect, 20 * u);
      }
      // over the picture and the words the drop is gone; it only condenses next to a control
      const near = p.in && !this.keyed && this.bodies.near(p.x, p.y, 66 * u);
      return p.in ? free(p.x, p.y, near ? 34 * u : 0) : free(this.drop.x.target, this.drop.y.target, 0);
    }
    return null;
  }

  private setHover(h: HoverInfo | null) {
    const o = this.hover;
    if (o === h || (o && h && o.item === h.item && o.index === h.index && o.rect.x === h.rect.x && o.rect.w === h.rect.w && o.rect.y === h.rect.y)) return;
    this.hover = h;
    this.hoverSubs.forEach((f) => f());
  }

  // ── frame ──────────────────────────────────────────────

  /**
   * The only place that asks for an animation frame. At most one is ever
   * outstanding: a second request while one is pending would double the
   * callbacks every frame until the page locks up.
   */
  private schedule(cb: FrameRequestCallback) {
    if (!this.raf) this.raf = requestAnimationFrame(cb);
  }

  readonly wake = () => {
    this.quiet = 0;
    if (this.inFrame) return; // the running frame looks at `quiet` when it ends
    clearTimeout(this.restTimer);
    this.restTimer = 0;
    if (this.restPending) {
      cancelAnimationFrame(this.raf);
      this.raf = 0;
      this.restPending = false;
    }
    if (this.raf || !this.renderer || !this.wanted || document.hidden || document.documentElement.dataset.book === "open") return;
    this.last = performance.now();
    this.schedule(this.frame);
  };

  private stop() {
    cancelAnimationFrame(this.raf);
    clearTimeout(this.restTimer);
    clearTimeout(this.warmTimer);
    this.warmTimer = 0;
    this.raf = 0;
    this.restPending = false;
  }

  get isIdle() {
    return this.quiet > 3 && !this.raf;
  }

  private tickBreath() {
    const now = performance.now();
    this.breathT += Math.min((now - this.breathAt) / 1000, 0.1);
    this.breathAt = now;
  }

  private readonly frame = (now: number) => {
    this.raf = 0;
    this.quiet++; // back to 0 if anything below moves or calls wake()
    this.inFrame = true;
    try {
      if (this.update(now)) this.quiet = 0;
    } finally {
      this.inFrame = false;
    }
    if (!this.renderer || !this.wanted || document.hidden) return;
    if (this.quiet <= 3) this.schedule(this.frame);
    else this.rest();
  };

  /** One frame. True while anything is still moving. */
  private update(now: number): boolean {
    const { renderer: r, field, scenes } = this;
    if (!r || !field || !scenes) return false;
    const dt = clamp((now - this.last) / 1000, 0.001, 0.034);
    this.last = now;
    const clock = performance.now();
    let act = false;
    r.tick();

    act = this.stepScroll(dt) || act;
    const [tilesIn] = r.flushUploads(this.flood.moving || this.scrollV > 0 ? 2.5 : 6);
    if (tilesIn) {
      this.wallDirty = act = true;
      scenes.markDirty();
    }
    if (r.hasUploads) act = true;
    if (clock < this.measureUntil) {
      this.bodies.invalidate();
      act = true;
    }
    this.bodies.measure();
    this.measureSceneTiles();
    this.measureSleeve();

    const p = this.pointer;
    if (clock - p.t > 24) {
      p.speed *= Math.exp(-dt / 0.03);
      if (p.speed < 5) p.speed = 0;
      else act = true;
    }

    // the drop
    const ctx = this.context();
    const target = this.aim(ctx);
    const dock = this.dock as Dock | null;
    if (target) this.drop.aim(target);
    act = this.drop.step(dt, this.still, !!dock || this.timeline.lensOpen, this.u) || act;
    act = this.stepLamp(dt, dock) || act;
    this.tickBreath();

    // tiles
    for (const t of field.tiles.values()) t.up.target = dock?.tile === t || this.boxed === t || (this.land === t && this.keyed) ? 1 : 0;
    for (const s of this.sceneTiles) {
      s.tile.up.target = dock?.tile === s.tile ? 1 : 0;
      if (s.tile.up.step(dt)) {
        scenes.markDirty();
        act = true;
      }
    }
    if (field.step(dt)) this.wallDirty = act = true;

    // travelling
    if (this.flood.step(dt)) act = true;
    this.followHome(dt);
    if (scenes.step(dt, this.still)) act = true;
    if (scenes.refresh(clock)) act = true;
    act = this.timeline.step(dt, ctx) || act;
    act = this.bodies.step(dt, this.still) || act;

    field.isFading = false;
    this.draw(dt, clock, ctx);
    if (field.isFading) {
      act = true;
      if (this.view === "wall" || this.flood.moving) this.wallDirty = true;
    }
    if (this.underText.size) this.cutText();
    this.finish(dock);
    if (this.dock && this.plateIn < 1) act = true;
    if (this.dock && this.ignition < 1 && this.drop.settled.x > 0.55) act = true;
    if (this.coat.moving) act = true;

    return act;
  }

  private context(): TimelineContext {
    const d = this.drop;
    return {
      bodies: this.bodies,
      stills: this.renderer!.stills,
      view: { w: this.W, h: this.H, dpr: this.dpr, rem: this.rem, u: this.u },
      pointer: this.pointer,
      still: this.still,
      slab: { x: d.x.x, y: d.y.x, hx: d.hx.x, hy: d.hy.x, settled: d.settled.x },
    };
  }

  private stepScroll(dt: number): boolean {
    const { field, wall } = this;
    if (!field || !wall || this.view !== "wall") return false;
    let act = false;
    if (this.scrollTo) {
      act = this.scrollTo.step(dt);
      wall.scroller.scrollTop = this.scrollTo.x;
      if (!act) this.scrollTo = null;
    }
    const y = wall.scroller.scrollTop;
    const dy = y - field.scroll;
    this.scrollV = lerp(this.scrollV, Math.abs(dy) / dt, 0.5);
    if (this.scrollV < 4) this.scrollV = 0;
    if (dy) {
      this.scrollDir = Math.sign(dy);
      field.setScroll(y);
      if (this.drop.flat.target === 1) this.drop.shift(-dy);
      this.savedScroll = y;
      this.wallDirty = act = true;
    }
    if (dy || this.wallDirty) field.prefetch(this.scrollDir);
    return act || this.scrollV > 0;
  }

  private stepLamp(dt: number, dock: Dock | null): boolean {
    const { lamp, pointer: p } = this;
    // follows the pointer; rests near the upper left of a keyboard selection
    const guided = this.keyed || !p.in;
    const at = dock?.rect ?? (this.boxed && this.field!.screenBox(this.boxed));
    const tx = guided ? (at ? at.x + at.w * 0.3 : lamp.x) : p.x;
    const ty = guided ? (at ? at.y + at.h * (dock ? 0.12 : 0.7) : lamp.y) : p.y;
    if (!lamp.on && (p.in || dock)) {
      lamp.on = true;
      lamp.x = tx;
      lamp.y = ty;
    }
    const ox = lamp.x;
    const oy = lamp.y;
    const k = 1 - Math.exp(-dt / 0.085);
    lamp.x += (tx - lamp.x) * k;
    lamp.y += (ty - lamp.y) * k;
    if (Math.abs(tx - lamp.x) + Math.abs(ty - lamp.y) < 0.25) {
      lamp.x = tx;
      lamp.y = ty;
    }
    this.lampA.target = lamp.on && this.view === "wall" && (p.in || this.keyed || !!dock) ? 1 : 0;
    const moved = this.lampA.step(dt) || lamp.x !== ox || lamp.y !== oy;
    lamp.a = this.lampA.x;
    if (moved && this.view === "wall") this.wallDirty = true;
    return moved;
  }

  /** While closing, the card's destination is wherever the tile is this very frame. */
  private followHome(dt: number) {
    const { field, land } = this;
    void dt;
    if (this.carry) {
      if (this.view !== "scene" || this.flood.x > CARRY) {
        this.carry = false;
        this.drop.vanish();
      } else this.pinToCard();
    }
    if (!land || !field) return;
    if (this.view !== "wall" || this.flood.x < 0.0009) {
      this.land = null;
      return;
    }
    this.home = field.screenBox(land, this.slabRect(land));
    if (this.keyed && !this.still && this.flood.x < CARRY) {
      this.pinToCard();
    }
  }

  private pinToCard() {
    const c = this.cardRect();
    const settled = this.drop.settled.x;
    this.drop.pin(c.x + c.w / 2, c.y + c.h / 2, c.w / 2, c.h / 2, 26 * this.u);
    this.drop.settled.x = settled;
  }

  /** Size settles onto the poster before the hand-over, so there is no last-frame jump. */
  private cardRect(): Rect {
    const q = clamp(this.flood.x);
    const g = this.still ? 1 : q * smoothstep(0, 0.07, q);
    if (this.whole) return mixRect(this.home, this.sleeve(), clamp(g * 1.002)); // there before the page takes over
    return mixRect(this.home, { x: 0, y: 0, w: this.W, h: this.H }, g);
  }

  /** The page that is open, or closing, keeps its picture whole. */
  private get whole(): boolean {
    const c = this.scenes?.current;
    return !!c && !!KINDS[c.kind].sleeve;
  }

  /** At least half of it in the window. */
  private onScreen(t: LiveSceneTile | null) {
    const r = t?.rect;
    return !!r && r.y + r.h / 2 > 0 && r.y + r.h / 2 < this.H;
  }

  private measureSceneTiles() {
    if (this.view !== "scene" || !this.sceneTiles.length) return;
    let moved = false;
    for (const t of this.sceneTiles) {
      const b = t.el.isConnected && !t.el.closest("[data-glass-hidden]") ? toRect(t.el.getBoundingClientRect()) : null;
      const r = b && b.w > 1 ? b : null;
      const o = t.rect;
      if (!!r !== !!o || (r && o && (r.x !== o.x || r.y !== o.y || r.w !== o.w || r.h !== o.h))) moved = true;
      if (r && o && !this.keyed && Math.abs(r.y - o.y) > 0.5) this.tilesMovedAt = performance.now();
      t.rect = r;
      if (r) t.tile.place(r, true);
    }
    if (!moved) return;
    this.scenes!.markDirty();
    // the page moved, the pointer did not: what is under it now?
    const p = this.pointer;
    if (p.in && !this.keyed) p.target = document.elementFromPoint(p.x, p.y);
  }

  // ── drawing ────────────────────────────────────────────

  private draw(dt: number, clock: number, ctx: TimelineContext) {
    const r = this.renderer!;
    const field = this.field!;
    const scenes = this.scenes!;
    const u = this.u;
    const q = this.flood.x;
    const opts = { now: clock, u, time: this.breathT, still: this.still, slabRadius: 26 * u };
    const lent = this.whole && !this.solo && !this.still && q > 0.0005 ? (this.land ?? field.byIndex(this.opened.index)) : null;
    if (lent !== this.lent) {
      this.lent = lent;
      this.wallDirty = true;
    }
    const sleeved = this.whole && q >= 0.9985 && !scenes.sw;
    if (sleeved !== this.sleeved) {
      this.sleeved = sleeved;
      if (sleeved) { // the page that came may be scrolled elsewhere than the one that went
        this.sleeveAt = null;
        this.measureSleeve();
      }
      scenes.markDirty();
    }

    if (q < 0.96) {
      if (!this.still && clock - this.wallAt > 34 && field.hasTopTier(this.dock?.tile ?? null)) this.wallDirty = true;
      if (this.wallDirty) {
        this.wallQuads = field.quads((t) => (t.up.x > 0.001 && !t.item?.box ? this.slabRect(t) : undefined), lent, opts);
        this.headQuads = field.headingQuads();
        this.cases = field.boxes(this.rem, clock);
        r.drawWall(this.wallQuads, this.headQuads, this.lamp, u, this.veil(), this.cases);
        this.wallDirty = false;
        this.wallAt = clock;
      }
    }
    if (q > 0.0005) {
      for (const i of scenes.sw ? [scenes.base, scenes.top] : [scenes.base]) {
        const s = scenes.slots[i];
        if (!s.scene) continue;
        if (!s.dirty) continue;
        s.dirty = false;
        r.drawScene(i, scenes.describe(i, clock, this.rem), i === scenes.top ? this.sceneQuads(clock) : [], { x: 0, y: 0, a: 0 }, u);
      }
    }

    // what the glass looks at
    let under: "wall" | "mix" | number = q <= 0.0005 ? "wall" : scenes.base;
    if (q > 0.0005 && q < 0.9985) {
      r.drawCard(this.cardDraw(q), this.flying(q, clock), u);
      under = "mix";
    } else if (q >= 0.9985 && scenes.sw) {
      r.drawCard(this.switchDraw(), this.changing(clock), u);
      under = "mix";
    }

    const f = this.glass;
    f.reset();
    // while a card lands, the slab thins out into it
    const thick = ((this.land && this.keyed) || this.carry ? 1 - smoothstep(0, CARRY, q) : 1);
    // the slab lies over controls; the lens keeps melting with its stem
    f.slabOnTop = this.drop.flat.x > 0.6 && !this.timeline.lensOpen;
    this.drop.draw(f, u, (this.dock?.small ? 20 : 26) * u, thick, this.still);
    this.slabWords(dt, thick);
    this.timeline.draw(f, dt, ctx);
    this.bodies.draw(f, u);
    r.drawGlass(f, under);
    this.lastSource = under;
  }

  private lastSource: "wall" | "mix" | number = "wall";

  private veil() {
    const top = this.source?.layout.top ?? 84;
    const y = this.field!.scroll;
    return { ...NO_VEIL, top: top, topStrength: 0.62 * clamp(y / 60) };
  }

  private sceneQuads(now: number) {
    const own = this.sleeved ? this.field!.cover(this.scenes!.current!, this.sleeve(), SLEEVE_RADIUS * this.u, 1, now) : null;
    const groups = new Map<HTMLElement | null, TileQuad[]>(own ? [[null, [own]]] : []);
    const lifted: TileQuad[] = [];
    for (const t of this.sceneTiles) {
      if (!t.rect) continue;
      // far off screen: must not take texture layers from what is visible (a film can have hundreds of bookmarks)
      if (t.rect.y > this.H * 1.3 || t.rect.y + t.rect.h < -this.H * 0.3) continue;
      const up = clamp(t.tile.up.x);
      const rect = up > 0.001 ? mixRect(t.rect, this.sceneSlab(t), up) : t.rect;
      const o = { now, u: this.u * 0.8, angle: -0.7, slabRadius: 20 * this.u };
      const q = this.field!.quad(t.tile, rect, o);
      if (up > 0.001) lifted.push(q);
      else {
        const k = t.clip ?? null;
        groups.set(k, [...(groups.get(k) ?? []), q]);
      }
    }
    const out = [...groups].map(([clip, quads]) => ({ quads, clip: clip ? toRect(clip.getBoundingClientRect()) : null, fade: this.clipFade(clip) }));
    if (this.field!.isFading) this.scenes!.markDirty();
    return [...out, { quads: lifted, clip: null, fade: null }];
  }

  /** Soft ends for a horizontal scroller, only where there is more to scroll to. */
  private clipFade(el: HTMLElement | null): [number, number, number, number] | null {
    if (!el || el.scrollWidth <= el.clientWidth + 1) return null;
    const b = el.getBoundingClientRect();
    const w = 2 * this.rem;
    const right = el.scrollWidth - el.clientWidth - el.scrollLeft;
    return [b.left, b.right, Math.min(el.scrollLeft, w), Math.min(right, w)];
  }

  /** The whole picture between its tile and its page. */
  private flying(q: number, now: number): TileQuad[] {
    if (!this.whole) return [];
    const { u } = this;
    const still = this.still;
    const from = lerp(9, 26, this.view === "scene" ? this.homeUp : clamp(this.land?.up.x ?? 0));
    const alpha = still || (this.solo && this.view === "scene") ? clamp(q) : this.solo ? smoothstep(0.02, 0.5, q) : 1;
    const rect = still || (this.solo && this.view === "scene") ? this.sleeve() : this.cardRect();
    const c = this.field!.cover(this.scenes!.slots[this.scenes!.base].scene!, rect, lerp(from, SLEEVE_RADIUS, clamp(q)) * u, alpha, now);
    return c ? [c] : [];
  }

  /** From one page to the next: each whole picture goes or comes on its own. */
  private changing(now: number): TileQuad[] {
    const s = this.scenes!;
    const { q: spring, kind, dir, from } = s.sw!;
    const q = clamp(spring.x);
    const was = this.sleeve();
    const el = this.sleeveEl !== this.sleeveOf ? this.sleeveEl : null; // the next page, once it is there
    const at = el ? toRect(el.getBoundingClientRect()) : sleeveBox(readView());
    const old = s.slots[s.base].scene;
    const next = s.slots[s.top].scene;
    const move = this.still || kind !== "slide" ? 0 : dir * at.w * 0.5;
    const r = SLEEVE_RADIUS * this.u;
    const out: (TileQuad | null)[] = [];
    if (old && KINDS[old.kind].sleeve) out.push(this.field!.cover(old, { ...was, x: was.x - move * q }, r, 1 - smoothstep(0, 0.7, q), now));
    if (next && KINDS[next.kind].sleeve) {
      const g = clamp(q * 1.002);
      const grows = kind === "card" && !!from && !this.still;
      out.push(this.field!.cover(next, grows ? mixRect(from, at, g * smoothstep(0, 0.07, g)) : { ...at, x: at.x + move * (1 - g) }, r, grows ? 1 : smoothstep(0.1, 0.8, g), now));
    }
    return out.filter((c) => c !== null);
  }

  private cardDraw(q: number): CardDraw {
    const c = this.cardRect();
    const u = this.u;
    const start = this.land ? lerp(9 * u, 26 * u, clamp(this.land.up.x)) : 26 * u;
    const face = this.solo || this.still ? -1 : this.cardFace.layer;
    return {
      under: "wall", over: this.scenes!.base,
      centre: [c.x + c.w / 2, c.y + c.h / 2], half: [c.w / 2, c.h / 2],
      radius: lerp(start, 10 * u, clamp(q)) * (1 - smoothstep(0.93, 1, q)),
      progress: clamp(q),
      fade: this.still || this.whole || (this.solo && this.view === "scene"),
      shift: 0,
      alpha: this.solo && this.view === "wall" ? smoothstep(0.02, 0.5, q) : 1,
      faceLayer: face, faceSource: this.cardFace.source, faceAspect: this.cardFace.aspect,
    };
  }

  private switchDraw(): CardDraw {
    const s = this.scenes!;
    const sw = s.sw!;
    const q = clamp(sw.q.x);
    const { W, H } = this;
    const full: Rect = { x: 0, y: 0, w: W, h: H };
    const whole = [s.base, s.top].some((i) => KINDS[s.slots[i].scene!.kind].sleeve);
    const from: Rect = sw.kind === "card" && sw.from ? sw.from : { x: sw.dir > 0 ? W * 1.02 : -W * 1.02, y: 0, w: W, h: H };
    const c = mixRect(from, full, sw.kind === "card" ? q * smoothstep(0, 0.07, q) : q);
    const scene = s.slots[s.top].scene!;
    return {
      under: s.base, over: s.top,
      centre: [c.x + c.w / 2, c.y + c.h / 2], half: [c.w / 2, c.h / 2],
      radius: (sw.kind === "card" ? lerp(20, 10, q) : 16) * this.u * (1 - smoothstep(0.9, 1, q)),
      progress: q,
      fade: sw.kind === "fade" || this.still || whole,
      shift: sw.kind === "slide" ? -sw.dir * W * 0.1 * q : 0,
      alpha: 1,
      faceLayer: sw.kind === "card" ? s.posterLayer(scene) : -1,
      faceSource: SRC_POSTER, faceAspect: this.renderer!.faceAspect,
    };
  }

  /** Title, ratings, coating and the raised buttons on the slab. */
  private slabWords(dt: number, thick: number) {
    const { dock, drop, glass: f, rem, u } = this;
    const r = this.renderer!;
    const settled = drop.settled.x;
    if (dock) {
      const key = `${dock.item.key}|${dock.item.version}|${dock.small}|${Math.round(dock.rect.w)}`;
      if (key !== this.plateKey || !this.plate) {
        this.plateKey = key;
        this.plateBlank = !dock.item.title && !dock.item.rows.length;
        this.plate = r.plates.get(
          { key: `${dock.item.version}|${dock.small ? 1 : 0}`, title: dock.item.title, rows: dock.item.rows, tier: tierIndex(dock.item.rating), small: dock.small },
          dock.rect.w, this.dpr, rem, this.font,
        );
        this.plateIn = 0;
        this.ignition = this.still ? 1 : 0;
      }
      this.lastRect = dock.rect;
    }
    this.plateIn = Math.min(this.plateIn + dt / 0.11, 1);
    if (dock && settled > 0.55) this.ignition = Math.min(1, this.ignition + dt / 0.62);
    const p = this.plate;
    const tier = p?.tier ?? 0;
    const look = TIER_LOOKS[tier];
    this.coat.target = dock && tier ? clamp(settled * 1.4 - 0.2) : 0;
    this.coat.step(dt);
    const d = this.lastRect;
    if (p && d) {
      const snap = (v: number) => Math.round(v * this.dpr) / this.dpr; // letters on whole device pixels
      f.plate = p.tex;
      f.plateRect = [snap(d.x), snap(d.y + d.h - p.h + (1 - settled) * 10), p.w, p.h];
      const fade = 1.9 * rem;
      f.info = [drop.x.x, d.y + d.h - p.textH - fade, drop.hx.x, fade * 1.25];
      // a bare picture (bookmark frames) stays clean: no dark foot without words
      f.infoAlpha = this.plateBlank ? 0 : (dock ? settled : settled * 0.9) * clamp(thick);
      f.slab = [drop.x.x, drop.y.x, drop.hx.x, drop.hy.x];
    } else f.infoAlpha = 0;
    const alpha = dock && !this.plateBlank ? clamp(settled * 1.3 - 0.3) * this.plateIn * clamp(thick) : 0;
    f.words = [alpha, 1 - (1 - this.ignition) ** 2, 0, tier];
    f.tint = [...look.rgb, this.coat.x * look.coat * (dock?.small ? 0.7 : 1) * clamp(thick)];
    f.glow = [...look.glow];
    f.lamp = [this.lamp.x, this.lamp.y, 0, u];
    f.sheen = dock
      ? [drop.x.x + (this.pointer.x - drop.x.x) * 0.35 - 20 * u, drop.y.x + (this.pointer.y - drop.y.x) * 0.22 - drop.hy.x * 0.45, smoothstep(0.3, 1, settled) * thick]
      : [0, 0, 0];
    f.solid = clamp(thick);
    this.breathe(f);

    const el = this.wall?.slab;
    if (el) {
      const on = dock && !dock.small && this.view === "wall";
      if (on) {
        const a = smoothstep(0.45, 0.95, settled) * clamp(thick);
        el.style.transform = `translate(${dock.rect.x}px, ${dock.rect.y}px)`;
        el.style.width = `${dock.rect.w}px`;
        el.style.height = `${dock.rect.h}px`;
        el.style.opacity = String(a);
        el.style.visibility = a > 0.05 ? "visible" : "hidden";
        if (this.hover && this.hover.item.key === dock.item.key)
          for (const b of this.slabButtons) f.thumb(dock.rect.x + b.x + b.w / 2, dock.rect.y + b.y + b.h / 2, b.w / 2, b.h / 2, a, 1);
      } else if (el.style.visibility !== "hidden") {
        el.style.opacity = "0";
        el.style.visibility = "hidden";
      }
    }
  }

  private breathe(f: GlassFrame) {
    const p = this.plate;
    if (p?.tier !== TOP_TIER || !this.dock) return;
    const b = breath(this.breathT, this.dock.tile.phase, this.still);
    f.breath = [b.swell, b.angle, f.plateRect[0] + p.titleX + p.titleW * (0.5 + b.sweep), Math.max(p.titleW * 0.2, 20 * this.u)];
  }

  private finish(dock: Dock | null) {
    const p = clamp(this.flood.x);
    if (p !== this.lastProgress) {
      this.lastProgress = p;
      this.progressSubs.forEach((f) => f(p));
    }
    this.publish();
    this.setHover(dock && !dock.small && this.view === "wall" ? { item: dock.item, index: dock.index, rect: dock.rect } : this.boxed?.item ? { item: this.boxed.item, index: this.boxed.index, rect: this.field!.screenBox(this.boxed) } : null);
    // get the picture and the sharp poster ready once the pointer has settled on something
    if (dock?.key !== this.settledKey) {
      this.settledKey = dock?.key ?? "";
      clearTimeout(this.stillTimer);
      if (dock)
        this.stillTimer = window.setTimeout(() => {
          this.field?.sharpen(dock.item);
          this.prefetchStill(dock.item.behind ?? dock.item.still);
        }, 110);
    }
    // keep it from being thrown out while it is in use
    if (dock?.item.poster && this.renderer?.large.peek(dock.item.poster)) this.field?.sharpen(dock.item);
  }

  private settledKey = "";

  // ── at rest ────────────────────────────────────────────

  /** Nothing moves: only SSS light still breathes, in small boxes at a low rate. */
  private rest() {
    if (this.still || document.hidden || !this.field) return;
    this.warmPlates();
    const slab = this.dock && this.plate?.tier === TOP_TIER && this.coat.x > 0.01;
    const tiles = this.view === "wall" && this.flood.x < 0.001 && this.field.hasTopTier(this.dock?.tile ?? null);
    if (!slab && !tiles) return;
    clearTimeout(this.restTimer);
    this.restTimer = window.setTimeout(() => {
      this.restTimer = 0;
      if (this.raf) return;
      this.restPending = true;
      this.schedule(this.breatheFrame);
    }, slab ? 6 : 24);
  }

  private readonly breatheFrame = () => {
    this.raf = 0;
    this.restPending = false;
    const { renderer: r, field } = this;
    if (!r || !field) return;
    this.tickBreath();
    const u = this.u;
    const boxes: Rect[] = [];
    if (this.view === "wall" && this.flood.x < 0.001) {
      const own: Rect[] = [];
      for (const t of field.tiles.values()) {
        if (t.tier !== TOP_TIER || t === this.dock?.tile || t.alpha.x < 0.5) continue;
        const b = field.screenBox(t);
        if (b.y > this.H || b.y + b.h < 0) continue;
        own.push({ x: b.x - 3, y: b.y - 3, w: b.w + 6, h: b.h + 6 });
        const angle = breath(this.breathT, t.phase, false).angle;
        for (const q of this.wallQuads) if (q.mode === 0 && q.tier === TOP_TIER && q.rect.x === b.x && q.rect.y === b.y) q.angle = angle;
      }
      if (own.length) r.drawWall(this.wallQuads, this.headQuads, this.lamp, u, this.veil(), this.cases, own);
      boxes.push(...own);
    }
    if (this.dock && this.plate?.tier === TOP_TIER) {
      this.breathe(this.glass);
      const d = this.drop;
      const m = 22 * u;
      boxes.push({ x: d.x.x - d.hx.x - m, y: d.y.x - d.hy.x - m, w: 2 * (d.hx.x + m), h: 2 * (d.hy.x + m) });
    }
    if (boxes.length) r.drawGlass(this.glass, this.lastSource, boxes);
    if (!this.raf) this.rest(); // unless something woke the full loop meanwhile
  };

  /** Rasterise words for visible tiles while idle, so hovering never waits. */
  private warmPlates() {
    if (this.warmTimer) return;
    this.warmTimer = window.setTimeout(() => {
      this.warmTimer = 0;
      const { field, renderer: r } = this;
      if (!field || !r || this.view !== "wall" || this.raf && !this.restPending) return;
      if (this.cases) r.prime();
      for (const t of field.tiles.values()) {
        const i = t.item;
        if (!i || i.wide || i.box) continue;
        const w = this.slabRect(t).w;
        const key = `${i.version}|0`;
        if (r.plates.has(`${key}|${Math.round(w * this.dpr) / this.dpr}|${this.dpr}`)) continue;
        r.plates.get({ key, title: i.title, rows: i.rows, tier: tierIndex(i.rating) }, w, this.dpr, this.rem, this.font);
        this.warmPlates();
        return;
      }
    }, 34);
  }
}
