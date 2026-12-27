import type { PlateRun } from "../stage/plate";
import { stillPoster, typePoster } from "../stage/type-poster";
import { tierIndex } from "../stage/tiers";
import type { StageItem } from "../stage/types";
import type { UserPreferences } from "@/hooks/use-user-preferences";

export interface WallMovie {
  id: string;
  title: string;
  year?: number | null;
  posterPath?: string | null;
  posterBlur?: string | null;
  fanartPath?: string | null;
  communityRating?: number | null;
  personalRating?: number | null;
  runtimeMinutes?: number | null;
  runtimeSeconds?: number | null;
  videoWidth?: number | null;
  videoHeight?: number | null;
  isFavorite?: boolean | null;
  isWatched?: boolean | null;
  dateAdded?: string | null;
  ageAtRelease?: number | null;
  // continue watching
  progress?: number;
  playbackPositionSeconds?: number | null;
  discLabel?: string | null;
  currentDisc?: number;
}

export interface WallPerson {
  id: string;
  name: string;
  type: string;
  photoPath?: string | null;
  photoBlur?: string | null;
  personalRating?: number | null;
  isFavorite?: boolean;
  movieCount: number;
}

export type WallEntry =
  | { kind: "movie"; section: "grid" | "continue" | "feature"; movie: WallMovie }
  | { kind: "person"; section: "grid"; person: WallPerson };

/** A library as a box on the shelf. */
export interface WallBox {
  id: string;
  name: string;
  count: number;
  /** Stage picture paths, the one in front first. */
  posters: string[];
}

/** Fewer posters per box when there are many: they are small then, and all of them stay in memory. */
export function boxItem(b: WallBox, among: number): StageItem {
  const posters = b.posters.slice(0, among > 11 ? 3 : 5);
  return {
    key: `b:${b.id}`, id: b.id, kind: "movie", title: b.name, poster: null, blur: null, still: null, rating: null, rows: [],
    box: { posters, note: String(b.count) }, version: `b:${b.id}|${b.name}|${b.count}`,
  };
}

/** Translated words the slab needs. */
export interface ItemText {
  locale: string;
  mine: string;
  minutes: (n: number) => string;
  left: (n: number) => string;
  films: (n: number) => string;
  age: (n: number) => string;
}

export function resolutionLabel(w?: number | null, h?: number | null): string | null {
  const W = w || 0;
  const H = h || 0;
  const steps: [number, string][] = [[8000, "8K"], [7000, "7K"], [6000, "6K"], [5000, "5K"], [3500, "4K"], [3000, "3K"], [2500, "2K"], [1920, "FHD"], [1280, "HD"]];
  for (const [min, label] of steps) if (W >= min) return label;
  if (H >= 576) return "576P";
  if (H >= 480) return "480P";
  if (H >= 360) return "360P";
  return H > 0 || W > 0 ? "240P" : null;
}

const M = 13.8; // meta line size, design px
const mineRuns = (t: ItemText, r: number): PlateRun[] => [
  { text: t.mine, size: M * 0.86, weight: 480, ink: 0.82, glow: 0.22, gap: M * 0.32 },
  { text: r.toFixed(1), size: M * 1.16, weight: 700, ink: 1, glow: 0.72, gap: M * 0.95 },
];
const tmdbRuns = (r: number): PlateRun[] => [
  { text: "TMDB", size: M * 0.8, weight: 520, ink: 0.62, glow: 0, gap: M * 0.32 },
  { text: r.toFixed(1), size: M * 0.96, weight: 520, ink: 0.74, glow: 0.05, gap: M * 0.95 },
];
const plain = (text: string): PlateRun => ({ text, size: M * 0.96, weight: 480, ink: 0.76, glow: 0.06, gap: M * 0.95 });

export function toItem(e: WallEntry, t: ItemText, prefs: Partial<UserPreferences> | undefined, captions = false): StageItem {
  const fx = prefs?.showTierEffects !== false;
  if (e.kind === "person") {
    const p = e.person;
    const mine = p.personalRating && p.personalRating > 0 ? p.personalRating : null;
    const showMine = mine != null && prefs?.showPersonRatingBadge !== false;
    return {
      key: `p:${p.id}`, id: p.id, kind: "person", title: p.name,
      poster: p.photoPath ?? typePoster(p.name), blur: p.photoBlur ?? null, still: null,
      rating: fx ? mine : null,
      rows: [...(showMine ? [mineRuns(t, mine)] : []), [plain(t.films(p.movieCount))]],
      label: p.photoPath && !captions ? { title: p.name, align: "center", lines: 2 } : undefined,
      caption: captions ? { title: p.name, sub: t.films(p.movieCount), right: showMine ? mine.toFixed(1) : undefined, tier: fx ? tierIndex(mine) : 0 } : undefined,
      version: `p:${p.id}|${p.name}|${showMine ? mine : ""}|${fx}|${p.movieCount}|${t.locale}`,
    };
  }
  const m = e.movie;
  const mine = m.personalRating && m.personalRating > 0 ? m.personalRating : null;
  const showMine = mine != null && prefs?.showMovieRatingBadge !== false;
  const minutes = m.runtimeMinutes ?? (m.runtimeSeconds ? Math.round(m.runtimeSeconds / 60) : 0);
  if (e.section === "continue") {
    const title = m.discLabel ? `${m.discLabel} · ${m.title}` : m.title;
    const done = (m.progress ?? 0) / 100;
    const left = minutes ? Math.max(1, Math.round(minutes * (1 - done))) : 0;
    const sub = left && done > 0 ? t.left(left) : m.year ? String(m.year) : undefined;
    return {
      key: `c:${m.id}`, id: m.id, kind: "movie", title, poster: m.posterPath ?? typePoster(m.title), blur: m.posterBlur ?? null, still: m.fanartPath ?? null,
      rating: null, wide: true, progress: done, rows: sub ? [[plain(sub)]] : [],
      label: { title, sub, align: "left", lines: 1 },
      version: `c:${m.id}|${title}|${sub}|${t.locale}`,
    };
  }
  const res = prefs?.showResolutionBadge !== false ? resolutionLabel(m.videoWidth, m.videoHeight) : null;
  const ratings = [...(showMine ? mineRuns(t, mine) : []), ...(m.communityRating ? tmdbRuns(m.communityRating) : [])];
  const facts = [...(m.year ? [plain(String(m.year))] : []), ...(minutes ? [plain(t.minutes(minutes))] : []), ...(res ? [plain(res)] : [])];
  const age = m.ageAtRelease != null ? [plain(t.age(m.ageAtRelease))] : [];
  if (e.section === "feature") {
    const sub = [m.year, minutes ? t.minutes(minutes) : null, showMine ? `${t.mine} ${mine.toFixed(1)}` : m.communityRating ? `TMDB ${m.communityRating.toFixed(1)}` : null].filter(Boolean).join("    ");
    return {
      key: `f:${m.id}`, id: m.id, kind: "movie", title: m.title, poster: m.posterPath ?? null, blur: null, still: m.fanartPath ?? null, wide: true, hero: true,
      rating: fx ? mine : null, rows: [ratings, facts].filter((r) => r.length),
      label: { title: m.title, sub, align: "left", lines: 1, big: true }, version: `f:${m.id}|${m.title}|${sub}|${fx}|${t.locale}`,
    };
  }
  const score = showMine ? mine.toFixed(1) : m.communityRating ? m.communityRating.toFixed(1) : undefined;
  return {
    key: `m:${m.id}`, id: m.id, kind: "movie", title: m.title, poster: m.posterPath ?? (m.fanartPath ? stillPoster(m.fanartPath) : typePoster(m.title, m.year ? String(m.year) : "")), blur: m.posterBlur ?? null, still: m.fanartPath ?? null,
    rating: fx ? mine : null,
    rows: [ratings, facts, age].filter((r) => r.length),
    caption: captions ? { title: m.title, sub: m.year ? String(m.year) : undefined, right: score, tier: fx && showMine ? tierIndex(mine) : 0 } : undefined,
    label: m.posterPath || !m.fanartPath || captions ? undefined : { title: m.title, sub: m.year ? String(m.year) : undefined, align: "center", lines: 3 },
    version: `m:${m.id}|${m.title}|${showMine ? mine : ""}|${m.communityRating ?? ""}|${m.year ?? ""}|${minutes}|${res}|${m.ageAtRelease ?? ""}|${fx}|${t.locale}`,
  };
}
