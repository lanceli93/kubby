import * as THREE from "three";
import { clamp, lerp, smooth } from "./util";

/** Page and binding sizes in world units. */
export const PW = 1.5;
export const PH = 2;
export const BOARD = 0.028;
export const OVERHANG = 0.045;
/** Height of the paper above the desk: it rests on the back board. */
const BASE = BOARD + 0.004;

const NX = 44;
const NY = 26;

/** Whole-book thickness for a gallery of n photos. */
export const bookThickness = (n: number) => 0.105 + 0.23 * (1 - Math.exp(-n / 60));

function gridUv(flip: boolean) {
  const u: number[] = [];
  for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) u.push(flip ? 1 - i / NX : i / NX, 1 - j / NY);
  return new THREE.Float32BufferAttribute(u, 2);
}

export interface Sheet {
  front: THREE.BufferGeometry;
  back: THREE.BufferGeometry;
  pos: THREE.BufferAttribute;
  nor: THREE.BufferAttribute;
}

/** One sheet of paper: two geometries sharing the same vertices, one per side. */
export function sheet(): Sheet {
  const n = (NX + 1) * (NY + 1);
  const pos = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const nor = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const id: number[] = [];
  for (let j = 0; j < NY; j++)
    for (let i = 0; i < NX; i++) {
      const k = j * (NX + 1) + i;
      id.push(k, k + NX + 1, k + 1, k + 1, k + NX + 1, k + NX + 2);
    }
  // The fold swallows light: darken the first centimetre next to the spine.
  const shade = new Float32Array(n * 3);
  for (let k = 0; k < n; k++) shade.fill(1 - 0.34 * Math.exp(-(((k % (NX + 1)) / NX) * PW) / 0.045), k * 3, k * 3 + 3);
  const col = new THREE.BufferAttribute(shade, 3);
  const make = (flip: boolean) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", pos);
    g.setAttribute("normal", nor);
    g.setAttribute("color", col);
    g.setAttribute("uv", gridUv(flip));
    g.setIndex(id);
    return g;
  };
  return { front: make(false), back: make(true), pos, nor };
}

/** Slope of a resting page at s (0 spine .. 1 edge) so it climbs from the spine to stack height h. */
const slope = (s: number, h: number, w: number) => (h / (w * 0.886)) * Math.exp(-(((s * PW) / w) ** 2));
const swell = (H: number) => 0.17 + Math.max(0, H - 0.12) * 1.15;

/**
 * Bend a sheet for turn progress t (0 right, 1 left). The tangent angle is
 * integrated along the paper, so it curls without ever stretching.
 * twist: which corner leads, 1 = the one near the reader, -1 = the far one.
 */
export function bendSheet(g: Sheet, x0: number, hR: number, hL: number, H: number, t: number, twist: number) {
  const P = g.pos.array as Float32Array;
  const N = g.nor.array as Float32Array;
  const ds = PW / NX;
  const w0 = swell(H);
  const still = t <= 0 || t >= 1;
  const sag = Math.sin(Math.PI * clamp(t));
  let k = 0;
  for (let j = 0; j <= NY; j++) {
    const v = j / NY;
    if (still && j) {
      // Resting pages are the same in every row.
      for (let i = 0; i <= NX; i++, k += 3) {
        const q = i * 3;
        P[k] = P[q]; P[k + 1] = P[q + 1]; P[k + 2] = (v - 0.5) * PH;
        N[k] = N[q]; N[k + 1] = N[q + 1]; N[k + 2] = 0;
      }
      continue;
    }
    const tt = clamp(t + ((v - 0.5) * twist + 0.15) * 0.14 * sag);
    const lead = smooth((tt - 0.28) / 0.44);
    const Lg = 0.62;
    let x = x0;
    let y = BASE;
    for (let i = 0; i <= NX; i++) {
      const s = i / NX;
      const w = lerp(1 - s, s, lead);
      const u = smooth(clamp(tt * (1 + Lg) - Lg * w));
      const al = slope(s, lerp(hR, hL, u), w0);
      const f = lerp(al, Math.PI - al, u);
      if (i) { x += Math.cos(f) * ds; y += Math.sin(f) * ds; }
      P[k] = x;
      P[k + 1] = Math.max(y, BASE);
      P[k + 2] = (v - 0.5) * PH;
      N[k] = -Math.sin(f);
      N[k + 1] = Math.cos(f);
      N[k + 2] = 0;
      k += 3;
    }
  }
  g.pos.needsUpdate = g.nor.needsUpdate = true;
}

/** Point on a resting page: u from the spine to the edge. Used to find photos on screen. */
export function restPoint(x0: number, h: number, H: number, dir: 1 | -1, u: number): { x: number; y: number } {
  const ds = PW / NX;
  let x = x0;
  let y = BASE;
  const n = u * NX;
  for (let i = 1; i <= n; i++) {
    const al = slope(i / NX, h, swell(H));
    x += dir * Math.cos(al) * ds;
    y += Math.sin(al) * ds;
  }
  return { x: x + dir * (n - Math.floor(n)) * ds, y };
}

/** The stack of paper under the top sheet. */
export function stack(): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  const n = NX + 1;
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array((n * 4 + 4) * 3), 3).setUsage(THREE.DynamicDrawUsage));
  const u: number[] = [];
  const id: number[] = [];
  for (let e = 0; e < 2; e++) for (let i = 0; i < n; i++) u.push((i / NX) * 1.5, 1, (i / NX) * 1.5, 0);
  u.push(0, 1, 0, 0, 2, 1, 2, 0);
  for (let e = 0; e < 2; e++)
    for (let i = 0; i < NX; i++) {
      const k = e * n * 2 + i * 2;
      id.push(k, k + 1, k + 2, k + 2, k + 1, k + 3);
    }
  const k = n * 4;
  id.push(k, k + 1, k + 2, k + 2, k + 1, k + 3);
  g.setAttribute("uv", new THREE.Float32BufferAttribute(u, 2));
  g.setIndex(id);
  return g;
}

export function shapeStack(g: THREE.BufferGeometry, x0: number, h: number, H: number, dir: 1 | -1) {
  const P = g.attributes.position.array as Float32Array;
  const uv = g.attributes.uv.array as Float32Array;
  const ds = PW / NX;
  const w = swell(H);
  // Keep the printed page edges the same thickness whatever the stack height.
  const rows = Math.max(0.02, h * 7);
  for (let e = 0; e < 2; e++) {
    let x = x0;
    let y = BASE;
    for (let i = 0; i <= NX; i++) {
      const al = slope(i / NX, h, w);
      if (i) { x += dir * Math.cos(al) * ds; y += Math.sin(al) * ds; }
      const a = e * (NX + 1) * 2 + i * 2;
      const z = (e ? 0.5 : -0.5) * PH * 0.999;
      const put = (q: number, Y: number, top: number) => { P[q * 3] = x; P[q * 3 + 1] = Y; P[q * 3 + 2] = z; uv[q * 2 + 1] = top; };
      put(a, y - 0.0012, rows);
      put(a + 1, BASE, 0);
      if (i === NX) {
        const q = (NX + 1) * 4 + e * 2;
        put(q, y - 0.0012, rows);
        put(q + 1, BASE, 0);
      }
    }
  }
  g.attributes.position.needsUpdate = g.attributes.uv.needsUpdate = true;
  g.computeVertexNormals();
}
