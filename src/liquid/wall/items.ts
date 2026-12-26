import type { PlateRun } from "../stage/plate";
import { stillPoster, typePoster } from "../stage/type-poster";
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
  | { kind: "movie"; section: "grid" | "continue"; movie: WallMovie }
  | { kind: "person"; section: "grid"; person: WallPerson };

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

const DAY = 86400000;

export function toItem(e: WallEntry, t: ItemText, prefs: Partial<UserPreferences> | undefined): StageItem {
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
      label: p.photoPath ? { title: p.name, align: "center", lines: 2 } : undefined,
      version: `p:${p.id}|${p.name}|${showMine ? mine : ""}|${fx}|${p.movieCount}|${t.locale}`,
      weight: (mine ?? 5) / 5 + (p.isFavorite ? 1.2 : 0),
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
      weight: 0,
    };
  }
  const res = prefs?.showResolutionBadge !== false ? resolutionLabel(m.videoWidth, m.videoHeight) : null;
  const ratings = [...(showMine ? mineRuns(t, mine) : []), ...(m.communityRating ? tmdbRuns(m.communityRating) : [])];
  const facts = [...(m.year ? [plain(String(m.year))] : []), ...(minutes ? [plain(t.minutes(minutes))] : []), ...(res ? [plain(res)] : [])];
  const age = m.ageAtRelease != null ? [plain(t.age(m.ageAtRelease))] : [];
  const fresh = m.dateAdded && Date.now() - Date.parse(m.dateAdded.replace(" ", "T") + "Z") < 30 * DAY;
  return {
    key: `m:${m.id}`, id: m.id, kind: "movie", title: m.title, poster: m.posterPath ?? (m.fanartPath ? stillPoster(m.fanartPath) : typePoster(m.title, m.year ? String(m.year) : "")), blur: m.posterBlur ?? null, still: m.fanartPath ?? null,
    rating: fx ? mine : null,
    rows: [ratings, facts, age].filter((r) => r.length),
    label: m.posterPath || !m.fanartPath ? undefined : { title: m.title, sub: m.year ? String(m.year) : undefined, align: "center", lines: 3 },
    version: `m:${m.id}|${m.title}|${showMine ? mine : ""}|${m.communityRating ?? ""}|${m.year ?? ""}|${minutes}|${res}|${m.ageAtRelease ?? ""}|${fx}|${t.locale}`,
    // the idle spotlight prefers what you love and what you have not seen
    weight: m.posterPath ? (mine ?? m.communityRating ?? 5) ** 2 / 40 + (m.isFavorite ? 1.6 : 0) + (m.isWatched ? 0 : 0.8) + (fresh ? 0.4 : 0) : 0,
  };
}
