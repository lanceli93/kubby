import { lensMap, lightTile, type Lens } from "./optics";

// Attaches the CSS glass to an element: writes the light tile and, on Chromium,
// a per-size refraction filter into custom properties that liquid.css reads.
// Everything here is an upgrade; without it the element is plain frosted glass.

export type SurfaceKind = "pill" | "orb" | "panel" | "track";

const SVG = "http://www.w3.org/2000/svg";
const MAP_SETTLE_MS = 90;

// Set by the head script (ui-mode.ts) for browsers that can't do it.
const canRefract = () => document.documentElement.dataset.noLens === undefined;

function lensFor(kind: SurfaceKind, w: number, h: number, radius: number, rem: number): Lens {
  const u = rem / 16;
  const m = Math.min(w, h) / 2;
  const r = Math.min(radius, m);
  if (kind === "orb") return { r, w: r * 0.8, h: r * 0.46, e: 0.55, gloss: 1 };
  if (kind === "panel") return { r, w: Math.min(13 * u, r * 0.55, m), h: Math.min(8.5 * u, r * 0.36), e: 1, gloss: 0.38 };
  if (kind === "track") return { r, w: Math.min(9 * u, m), h: 6 * u, e: 1, gloss: 0.9 };
  return { r, w: Math.min(15 * u, m), h: 10 * u, e: 1, gloss: 1 };
}

// ── shared SVG filters, one per lens + size ──────────────
interface Filter {
  id: string;
  users: number;
  ready: Promise<void>;
  node: SVGFilterElement;
}
const filters = new Map<string, Filter>();
let serial = 0;
let defs: SVGSVGElement | null = null;

function node(name: string, attrs: Record<string, string | number>, parent: Element) {
  const n = document.createElementNS(SVG, name);
  for (const k in attrs) n.setAttribute(k, String(attrs[k]));
  parent.appendChild(n);
  return n;
}

function acquire(key: string, L: Lens, w: number, h: number): Filter {
  let f = filters.get(key);
  if (!f) {
    if (!defs?.isConnected) {
      defs = document.createElementNS(SVG, "svg");
      defs.setAttribute("aria-hidden", "true");
      defs.style.cssText = "position:absolute;width:0;height:0;overflow:hidden";
      document.body.appendChild(defs);
    }
    const map = lensMap(L, w, h);
    const id = `lg-${++serial}`;
    const el = node(
      "filter",
      { id, filterUnits: "userSpaceOnUse", x: 0, y: 0, width: w, height: h, "color-interpolation-filters": "sRGB" },
      defs,
    ) as SVGFilterElement;
    node("feImage", { href: map.url, x: 0, y: 0, width: w, height: h, preserveAspectRatio: "none", result: "m" }, el);
    node(
      "feDisplacementMap",
      { in: "SourceGraphic", in2: "m", scale: map.scale.toFixed(2), xChannelSelector: "R", yChannelSelector: "G" },
      el,
    );
    const img = new Image();
    img.src = map.url;
    f = { id, users: 0, node: el, ready: img.decode().catch(() => undefined) };
    filters.set(key, f);
  }
  f.users++;
  return f;
}

function release(key: string) {
  const f = filters.get(key);
  if (!f || --f.users > 0) return;
  // Keep it briefly: dialogs and menus reopen at the same size.
  setTimeout(() => {
    if (f.users > 0 || filters.get(key) !== f) return;
    filters.delete(key);
    f.node.remove();
  }, 20_000);
}

// ── elements ─────────────────────────────────────────────
interface Attached {
  el: HTMLElement;
  kind: SurfaceKind;
  key?: string;
  light?: string;
  timer?: ReturnType<typeof setTimeout>;
}
const attached = new Map<Element, Attached>();
let observer: ResizeObserver | null = null;

function clearMap(a: Attached) {
  if (!a.key) return;
  release(a.key);
  a.key = undefined;
  a.el.style.removeProperty("--lg-lens");
}

function applyMap(a: Attached, L: Lens, w: number, h: number) {
  const key = `${a.kind}|${L.r.toFixed(1)}|${w}x${h}`;
  if (a.key === key) return;
  clearMap(a);
  const f = acquire(key, L, w, h);
  a.key = key;
  // Before the map is decoded the filter would shift everything sideways.
  void f.ready.then(() => {
    if (a.key === key) a.el.style.setProperty("--lg-lens", `url(#${f.id})`);
  });
}

function update(a: Attached, first: boolean) {
  const { el } = a;
  // offset* ignore transforms, so an opening animation does not matter.
  const w = el.offsetWidth;
  const h = el.offsetHeight;
  if (!w || !h) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  const radius = parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0;
  const L = lensFor(a.kind, w, h, radius, rem);
  const t = lightTile(L, dpr);
  if (a.light !== t.url) {
    a.light = t.url;
    el.style.setProperty("--lg-light", t.url);
    el.style.setProperty("--lg-slice", String(t.slice));
    el.style.setProperty("--lg-size", `${t.size}px`);
  }
  el.dataset.lgLit = "";
  if (!canRefract()) return;
  clearTimeout(a.timer);
  if (first) applyMap(a, L, w, h);
  else {
    if (a.key && a.key !== `${a.kind}|${L.r.toFixed(1)}|${w}x${h}`) clearMap(a);
    a.timer = setTimeout(() => applyMap(a, L, w, h), MAP_SETTLE_MS);
  }
}

export function attachSurface(el: HTMLElement, kind: SurfaceKind): () => void {
  const a: Attached = { el, kind };
  attached.set(el, a);
  observer ??= new ResizeObserver((entries) => {
    for (const e of entries) {
      const x = attached.get(e.target);
      if (x) update(x, !x.light);
    }
  });
  update(a, true);
  observer.observe(el);
  return () => {
    clearTimeout(a.timer);
    observer?.unobserve(el);
    clearMap(a);
    attached.delete(el);
  };
}
