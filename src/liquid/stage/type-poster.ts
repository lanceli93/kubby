import { breakUnits } from "./label-cache";
import { phaseOf } from "./tiers";

// Films and people without a picture still get a poster: their name, set large.
// Encoded in the item's `poster` field, so slab, card and backdrop need no
// special cases.

const TYPE = "type:";
const STILL = "still:";
const SEP = "\u0001";

export const typePoster = (title: string, note = "") => `${TYPE}${title}${SEP}${note}`;
/** Use the middle of a landscape still as a portrait. */
export const stillPoster = (path: string) => `${STILL}${path}`;

export type PosterSource = { kind: "file" | "still"; path: string } | { kind: "type"; title: string; note: string };

export function parsePoster(p: string): PosterSource {
  if (p.startsWith(STILL)) return { kind: "still", path: p.slice(STILL.length) };
  if (p.startsWith(TYPE)) {
    const [title, note] = p.slice(TYPE.length).split(SEP);
    return { kind: "type", title, note };
  }
  return { kind: "file", path: p };
}

export function drawTypePoster(w: number, h: number, title: string, note: string, font: string, ghost = ""): ImageBitmap {
  const c = new OffscreenCanvas(w, h);
  const x = c.getContext("2d", { willReadFrequently: true })!; // drawn in memory: it goes straight into a texture, and fetching it back from the GPU took 60 ms the first time
  // muted, cool to plum: related to the interface, different enough to tell neighbours apart
  const hue = 205 + phaseOf(title) * 115;
  const g = x.createLinearGradient(0, 0, w * 0.35, h);
  g.addColorStop(0, `hsl(${hue} 20% 19%)`);
  g.addColorStop(1, `hsl(${hue + 14} 24% 8%)`);
  x.fillStyle = g;
  x.fillRect(0, 0, w, h);

  // cards that carry their own caption only get a faint, cropped initial
  const initial = Array.from(ghost.trim())[0];
  if (initial) {
    x.font = `740 ${h * 1.35}px ${font}`;
    x.textAlign = "right";
    x.textBaseline = "middle";
    x.fillStyle = "rgba(230,230,240,.09)";
    x.fillText(initial.toUpperCase(), w * 0.97, h * 0.54);
    x.textAlign = "left";
  }

  const pad = w * 0.092;
  const max = w - pad * 2;
  const words = breakUnits(title);
  const set = (size: number) => {
    x.font = `720 ${size}px ${font}`;
    x.letterSpacing = "-0.025em";
  };
  const flow = () => {
    const out: string[] = [];
    let l = "";
    for (const u of words) {
      if (l && x.measureText((l + u).trimEnd()).width > max) {
        out.push(l.trimEnd());
        l = u.trimStart();
      } else l += u;
    }
    if (l.trim()) out.push(l.trimEnd());
    return out;
  };
  let size = w * 0.21;
  let lines: string[] = [];
  for (; size > w * 0.075; size *= 0.94) {
    set(size);
    lines = flow();
    if (lines.length * size * 1.02 < h * 0.62 && lines.every((s) => x.measureText(s).width <= max)) break;
  }
  x.fillStyle = "#e6e6ee";
  x.textBaseline = "alphabetic";
  lines.forEach((s, i) => x.fillText(s, pad - size * 0.03, pad + size * 0.8 + i * size * 1.02));
  if (note) {
    x.fillStyle = "rgba(230,230,240,.28)";
    x.fillRect(pad, h - pad - w * 0.115, w * 0.11, Math.max(1, w * 0.007));
    x.font = `520 ${w * 0.072}px ${font}`;
    x.letterSpacing = "0px";
    x.fillStyle = "rgba(230,230,240,.72)";
    x.fillText(note, pad, h - pad);
  }
  return c.transferToImageBitmap();
}
