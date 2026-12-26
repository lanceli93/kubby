import * as THREE from "three";
import { bindingHue, setFont, toneCss, type Drawable } from "./compose";
import type { ImageMeta } from "./images";
import { softShadows } from "./soft-shadow";
import type { BookPerson } from "./types";
import { clamp } from "./util";

/** Colour of the lamp. Cloth, foil and wood take it as it is. */
export const LAMP = "#ffe2c4";
/** Pages mostly cancel it, so photographs keep their own colours. */
const UNTINT = (() => {
  const c = new THREE.Color(LAMP);
  const f = (v: number) => (c.r / v) ** 0.82;
  return new THREE.Color().setRGB(1, f(c.g), f(c.b), THREE.LinearSRGBColorSpace).multiplyScalar(0.93);
})();

function canvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const x = c.getContext("2d");
  if (!x) throw new Error("2d canvas unavailable");
  return { c, x };
}

const texture = (c: HTMLCanvasElement, srgb: boolean, anisotropy = 8) => {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = anisotropy;
  return t;
};

/** Woven linen: a tile of thread highlights, added to the cover colour and used as height. */
function weave() {
  const n = 256;
  const { c, x } = canvas(n, n);
  const d = x.createImageData(n, n);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const over = ((i >> 1) + (j >> 1)) % 2 ? 1 : -1;
      const slub = Math.sin((j / n) * Math.PI * 2 * 37 + Math.sin((i / n) * Math.PI * 2 * 2) * 2) * 9;
      const v = 128 + (Math.random() - 0.5) * 52 + over * 26 + slub;
      const k = (j * n + i) * 4;
      d.data[k] = d.data[k + 1] = d.data[k + 2] = v;
      d.data[k + 3] = 255;
    }
  x.putImageData(d, 0, 0);
  return c;
}

export const COVER_W = 1000;
export const COVER_H = Math.round((COVER_W * 2.09) / 1.545);

/** Cloth boards with a tipped-in photograph and foil lettering. */
export function coverMaterial(person: BookPerson, meta: ImageMeta, photo: Drawable | null) {
  const W = COVER_W;
  const H = COVER_H;
  const k = W / 1240;
  const color = canvas(W, H);
  const bump = canvas(W, H);
  const metal = canvas(W, H);
  const thread = weave();
  const cloth = clothColor(meta, 0.25);

  color.x.fillStyle = `#${cloth.getHexString()}`;
  color.x.fillRect(0, 0, W, H);
  color.x.globalCompositeOperation = "overlay";
  color.x.globalAlpha = 0.42;
  color.x.fillStyle = color.x.createPattern(thread, "repeat") ?? "#808080";
  color.x.fillRect(0, 0, W, H);
  color.x.globalAlpha = 1;
  color.x.globalCompositeOperation = "source-over";
  bump.x.fillStyle = bump.x.createPattern(thread, "repeat") ?? "#808080";
  bump.x.fillRect(0, 0, W, H);
  metal.x.fillStyle = "rgb(0,235,0)";
  metal.x.fillRect(0, 0, W, H);

  // The window follows the photo's own shape, within what looks right on a cover.
  const a = meta.aspect ?? 0.8;
  const box = clamp(a, 0.74, 1.5);
  const pw = a > 1 ? 860 * k : 740 * k;
  const ph = Math.min(pw / box, 940 * k);
  const px = (W - pw) / 2;
  const py = 250 * k + (920 * k - ph) * 0.42;
  bump.x.fillStyle = "#3a3a3a";
  bump.x.fillRect(px - 7, py - 7, pw + 14, ph + 14);
  bump.x.fillStyle = "#606060";
  bump.x.fillRect(px, py, pw, ph);
  metal.x.fillStyle = "rgb(0,128,0)";
  metal.x.fillRect(px, py, pw, ph);
  if (photo) {
    const iw = "naturalWidth" in photo ? photo.naturalWidth : photo.width;
    const ih = "naturalHeight" in photo ? photo.naturalHeight : photo.height;
    const s = Math.max(pw / iw, ph / ih);
    const sw = pw / s;
    const sh = ph / s;
    const fx = meta.focus?.x ?? 0.5;
    const sy = meta.focus ? clamp(meta.focus.y * ih - sh * 0.36, 0, ih - sh) : (ih - sh) * 0.15;
    color.x.imageSmoothingQuality = "high";
    color.x.fillStyle = "#fff";
    color.x.drawImage(photo, clamp(fx * iw - sw / 2, 0, iw - sw), sy, sw, sh, px, py, pw, ph);
  } else {
    color.x.fillStyle = toneCss(meta, 0.3);
    color.x.fillRect(px, py, pw, ph);
  }

  // Foil: smooth, metallic, pressed into the cloth.
  const layers: [CanvasRenderingContext2D, string][] = [[color.x, "#f1dcae"], [bump.x, "#101010"], [metal.x, "rgb(0,92,125)"]];
  let size = 128 * k;
  for (; size > 40 * k; size -= 3) {
    setFont(color.x, 800, size, "expanded", -1);
    if (color.x.measureText(person.name).width < 960 * k) break;
  }
  for (const [x, fill] of layers) {
    x.fillStyle = fill;
    x.textAlign = "center";
    setFont(x, 800, size, "expanded", -1);
    x.fillText(person.name, W / 2, (person.altName ? 1370 : 1400) * k);
    if (person.altName) {
      setFont(x, 500, 40 * k, "normal", 6 * k);
      x.fillText(person.altName, W / 2, 1450 * k);
    }
  }
  const mr = texture(metal.c, false);
  const linen = clothTile(thread);
  return {
    cover: softShadows(new THREE.MeshPhysicalMaterial({ map: texture(color.c, true, 16), bumpMap: texture(bump.c, false), bumpScale: 1.3, metalnessMap: mr, roughnessMap: mr, metalness: 1, roughness: 1 })),
    cloth: softShadows(new THREE.MeshStandardMaterial({ color: clothColor(meta, 0.21).multiplyScalar(1.5), map: linen.map, bumpMap: linen.bump, bumpScale: 1.1, roughness: 0.95 })),
    endpaper: softShadows(new THREE.MeshStandardMaterial({ color: clothColor(meta, 0.24), roughness: 0.85 })),
  };
}

/** The same linen, tiled over the plain boards and the spine at the cover's scale. */
function clothTile(thread: HTMLCanvasElement) {
  const { c, x } = canvas(thread.width, thread.height);
  x.fillStyle = "#fff";
  x.fillRect(0, 0, c.width, c.height);
  x.globalAlpha = 0.34;
  x.drawImage(thread, 0, 0);
  const map = texture(c, true);
  const bump = texture(thread, false);
  for (const t of [map, bump]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(COVER_W / 256, COVER_H / 256);
  }
  return { map, bump };
}

/** Binding cloth in the photo's own colour. */
function clothColor(m: ImageMeta, light: number) {
  const s = m.sat < 0.05 ? 0.1 : clamp(m.sat * 0.9, 0.24, 0.44);
  const c = new THREE.Color().setHSL(bindingHue(m), s, light, THREE.SRGBColorSpace);
  // Half of the lamp's tint taken back, or reds turn to brown.
  return c.multiply(new THREE.Color(1, UNTINT.g / UNTINT.r, UNTINT.b / UNTINT.r).lerp(new THREE.Color(1, 1, 1), 0.4));
}

/** Cut paper edges. */
export function edgeMaterial() {
  const { c, x } = canvas(32, 128);
  for (let j = 0; j < 128; j++) {
    const v = Math.round(212 + Math.random() * 40 - (j % 4 === 0 ? 60 : 0));
    x.fillStyle = `rgb(${v},${v},${Math.round(v * 0.985)})`;
    x.fillRect(0, j, 32, 1);
  }
  const t = texture(c, true);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return softShadows(new THREE.MeshStandardMaterial({ map: t, roughness: 0.9, side: THREE.DoubleSide }));
}

export function pageMaterial(side: "front" | "back") {
  const m = softShadows(new THREE.MeshPhysicalMaterial({
    map: blank(),
    color: UNTINT,
    roughness: 0.74,
    specularIntensity: 0.55,
    clearcoat: 0.07,
    clearcoatRoughness: 0.36,
    envMapIntensity: 0.3,
    vertexColors: true,
    side: side === "front" ? THREE.FrontSide : THREE.BackSide,
    shadowSide: THREE.DoubleSide,
  }));
  const shadows = m.onBeforeCompile;
  m.onBeforeCompile = (s, r) => {
    shadows(s, r);
    s.fragmentShader = s.fragmentShader.replace("#include <map_fragment>", "diffuseColor *= sRGBTransferEOTF(texture2D(map, vMapUv));");
  };
  m.customProgramCacheKey = () => "book-page";
  return m;
}

/** Stands in until a page is assigned, so the shader is compiled only once. */
function blank() {
  const t = new THREE.DataTexture(new Uint8Array([235, 233, 228, 255]), 1, 1);
  t.needsUpdate = true;
  return t;
}

/** Warm softboxes for foil and paper sheen. */
export function studio(r: THREE.WebGLRenderer): THREE.WebGLRenderTarget {
  const s = new THREE.Scene();
  s.background = new THREE.Color(0.02, 0.021, 0.025);
  const own: { dispose(): void }[] = [];
  const box = (x: number, y: number, z: number, w: number, h: number, c: string, k: number) => {
    const g = new THREE.PlaneGeometry(w, h);
    const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide });
    const m = new THREE.Mesh(g, mat);
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    s.add(m);
    own.push(g, mat);
  };
  box(-5, 2.5, 4, 1.1, 6, "#ffe9d0", 6);
  box(5.5, 1, 3, 0.8, 7, "#dfe0ee", 4.5);
  box(0, 6, 2, 8, 1.2, "#fff3e2", 6.5);
  box(0, 1, 8, 2.2, 3, "#ffffff", 0.6);
  const p = new THREE.PMREMGenerator(r);
  const t = p.fromScene(s, 0.015);
  p.dispose();
  own.forEach((o) => o.dispose());
  return t;
}
