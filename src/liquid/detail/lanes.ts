import type { TimelineMark } from "@/liquid/stage/marks";
import { resolveImageSrc } from "@/lib/image-utils";
import type { Bookmark, Disc, Movie } from "./types";

// One tube for the whole film. Several discs lie end to end in it.

export interface Lane {
  disc: number;
  label: string | null;
  /** Seconds from the start of the tube. */
  start: number;
  length: number;
}

const seconds = (m: Pick<Movie, "runtimeSeconds" | "runtimeMinutes">) => m.runtimeSeconds || (m.runtimeMinutes ?? 0) * 60;

export function makeLanes(movie: Movie, bookmarks: readonly Bookmark[], discName: (n: number) => string): Lane[] {
  const last = (disc: number) => bookmarks.reduce((a, b) => ((b.discNumber ?? 1) === disc ? Math.max(a, b.timestampSeconds) : a), 0);
  const discs = movie.discs.length > 1 ? movie.discs : [];
  if (!discs.length) {
    // a wrong runtime must not push bookmarks off the end
    const length = Math.max(seconds(movie), last(1) ? last(1) * 1.02 : 0);
    return length > 0 ? [{ disc: 1, label: null, start: 0, length }] : [];
  }
  const share = seconds(movie) / discs.length;
  let start = 0;
  return discs.map((d: Disc) => {
    const lane = { disc: d.discNumber, label: d.label || discName(d.discNumber), start, length: Math.max(d.runtimeSeconds || share || 1, last(d.discNumber) * 1.02) };
    start += lane.length;
    return lane;
  });
}

export const total = (lanes: readonly Lane[]) => lanes.reduce((a, l) => a + l.length, 0);

export function laneAt(lanes: readonly Lane[], t: number): { lane: Lane; t: number } {
  const lane = [...lanes].reverse().find((l) => t >= l.start) ?? lanes[0];
  return { lane, t: Math.min(Math.max(0, t - lane.start), lane.length) };
}

export const onTube = (lanes: readonly Lane[], b: Pick<Bookmark, "discNumber" | "timestampSeconds">) =>
  (lanes.find((l) => l.disc === (b.discNumber ?? 1))?.start ?? 0) + b.timestampSeconds;

/** What one bead stands for: a bookmark, or a stretch with several. */
export interface Bead extends TimelineMark {
  items: Bookmark[];
}

const shotOf = (b: Bookmark) => (b.thumbnailPath ? { url: resolveImageSrc(b.thumbnailPath, 640), aspect: b.thumbnailAspect || 16 / 9 } : null);

/**
 * The tube spreads a few neighbours by itself. With more bookmarks than it has
 * room for, each stretch of it gets one bead with a number.
 */
export function makeBeads(bookmarks: readonly Bookmark[], lanes: readonly Lane[], width: number, u: number, color: (type: string | null | undefined) => string): Bead[] {
  const D = total(lanes) || 1;
  const single = (b: Bookmark): Bead => ({ id: b.id, t: onTube(lanes, b), color: color(b.iconType), shot: shotOf(b), items: [b] });
  const cells = Math.max(4, Math.min(22, Math.floor(width / (38 * u))));
  if (!width || bookmarks.length <= cells * 0.9) return bookmarks.map(single);
  const size = D / cells;
  const margin = Math.min(0.45, (14 * u) / (width / cells));
  const out: Bead[] = [];
  for (let k = 0; k < cells; k++) {
    const own = bookmarks.filter((b) => Math.min(cells - 1, Math.floor(onTube(lanes, b) / size)) === k);
    if (!own.length) continue;
    const mean = own.reduce((a, b) => a + onTube(lanes, b), 0) / own.length / size - k;
    const t = (k + Math.min(1 - margin, Math.max(margin, mean))) * size;
    if (own.length === 1) {
      out.push({ ...single(own[0]), t });
      continue;
    }
    // the kind that occurs most gives the colour
    const votes = new Map<string, number>();
    for (const b of own) votes.set(b.iconType ?? "bookmark", (votes.get(b.iconType ?? "bookmark") ?? 0) + 1);
    const kind = [...votes].sort((a, b) => b[1] - a[1])[0][0];
    out.push({ id: `+${own[0].id}`, t, color: color(kind), shot: shotOf(own.find((b) => b.thumbnailPath) ?? own[0]), items: own });
  }
  return out;
}
