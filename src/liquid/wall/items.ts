import type { PlateRun } from "../stage/plate";
import { stillPoster, typePoster } from "../stage/type-poster";
import { tierIndex } from "../stage/tiers";
import type { StageItem } from "../stage/types";
import type { StageKind } from "../domains";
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
  // shows
  seasonCount?: number | null;
  episodeCount?: number | null;
  /** The episode this card stands for; everything else is about the show. */
  episode?: { id: string; season: number; number: number; title?: string | null; still?: string | null };
  // continue watching
  progress?: number;
  playbackPositionSeconds?: number | null;
  discLabel?: string | null;
  // albums
  artist?: string;
  artistId?: string | null;
  trackCount?: number;
  currentDisc?: number;
  /** Next in line, but not started yet. */
  fresh?: boolean;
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
  /** In the TV area, instead of movieCount. */
  showCount?: number;
  /** Artists. */
  albumCount?: number;
}

/** Titles have a poster and a cast, people a portrait and titles. */
export type TitleKind = "movie" | "show" | "album";
export type PersonKind = "person" | "tvPerson" | "artist";

export interface TitleEntry {
  kind: TitleKind;
  section: "grid" | "continue";
  movie: WallMovie;
}
export interface PersonEntry {
  kind: PersonKind;
  section: "grid";
  person: WallPerson;
}
export type WallEntry = TitleEntry | PersonEntry;

export const isTitle = (e: WallEntry): e is TitleEntry => "movie" in e;
export const entryId = (e: WallEntry) => (isTitle(e) ? e.movie.id : e.person.id);
export const entryName = (e: WallEntry) => (isTitle(e) ? e.movie.title : e.person.name);

/** A library as a box on the shelf. */
export interface WallBox {
  id: string;
  name: string;
  count: number;
  /** Stage picture paths, the one in front first. */
  posters: string[];
}

export function boxItem(b: WallBox, fan: number, kind: StageKind): StageItem {
  const posters = b.posters.slice(0, fan);
  return {
    key: `b:${b.id}`, id: b.id, kind, title: b.name, poster: null, blur: null, still: null, rating: null, rows: [],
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
  // only where shows are listed
  seasons?: (n: number) => string;
  episodes?: (n: number) => string;
  /** "S2 E5" */
  place?: (season: number, episode: number) => string;
  // only where albums are listed
  songs?: (n: number) => string;
}

/** Preference that switches the own rating on the slab and the caption. */
const BADGE: Partial<Record<StageKind, keyof UserPreferences>> = {
  movie: "showMovieRatingBadge", show: "showTvShowRatingBadge", person: "showPersonRatingBadge", tvPerson: "showPersonRatingBadge",
};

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
  const b = BADGE[e.kind];
  const badge = !b || prefs?.[b] !== false;
  if (!isTitle(e)) {
    const p = e.person;
    const mine = p.personalRating && p.personalRating > 0 ? p.personalRating : null;
    const showMine = mine != null && badge;
    const credits = p.showCount ?? p.albumCount ?? p.movieCount;
    return {
      key: `p:${p.id}`, id: p.id, kind: e.kind, title: p.name,
      poster: p.photoPath ?? typePoster(p.name), blur: p.photoBlur ?? null, still: null,
      rating: fx ? mine : null,
      rows: [...(showMine ? [mineRuns(t, mine)] : []), [plain(t.films(credits))]],
      label: p.photoPath && !captions ? { title: p.name, align: "center", lines: 2 } : undefined,
      caption: captions ? { title: p.name, sub: t.films(credits), right: showMine ? mine.toFixed(1) : undefined, tier: fx ? tierIndex(mine) : 0 } : undefined,
      version: `p:${p.id}|${p.name}|${showMine ? mine : ""}|${fx}|${credits}|${t.locale}`,
    };
  }
  const m = e.movie;
  const mine = m.personalRating && m.personalRating > 0 ? m.personalRating : null;
  const showMine = mine != null && badge;
  const minutes = m.runtimeMinutes ?? (m.runtimeSeconds ? Math.round(m.runtimeSeconds / 60) : 0);
  if (e.section === "continue") {
    const title = m.discLabel ? `${m.discLabel} · ${m.title}` : m.title;
    const done = (m.progress ?? 0) / 100;
    const left = minutes ? Math.max(1, Math.round(minutes * (1 - done))) : 0;
    const ep = m.episode;
    const rest = left && done > 0 ? t.left(left) : ep ? ep.title : m.year ? String(m.year) : undefined;
    const sub = [ep && t.place?.(ep.season, ep.number), rest].filter(Boolean).join(" · ") || undefined;
    const still = ep?.still ?? m.fanartPath ?? null;
    return {
      key: `c:${m.id}`, id: m.id, kind: e.kind, title, poster: m.posterPath ?? typePoster(m.title), blur: m.posterBlur ?? null, still, behind: m.fanartPath,
      rating: null, wide: true, progress: done, rows: sub ? [[plain(sub)]] : [],
      label: { title, sub, align: "left", lines: 1 },
      version: `c:${m.id}|${title}|${sub}|${still}|${t.locale}`,
    };
  }
  if (e.kind === "album") {
    const year = m.year ? String(m.year) : undefined;
    const songs = m.trackCount && t.songs ? t.songs(m.trackCount) : null;
    return {
      key: `a:${m.id}`, id: m.id, kind: e.kind, title: m.title, poster: m.posterPath ?? typePoster(m.title, m.artist), blur: m.posterBlur ?? null, still: null, rating: null,
      rows: [m.artist ? [plain(m.artist)] : [], [year, songs].flatMap((s) => (s ? [plain(s)] : []))].filter((r) => r.length),
      caption: captions ? { title: m.title, sub: m.artist, right: year, tier: 0 } : undefined,
      version: `a:${m.id}|${m.title}|${m.artist ?? ""}|${year ?? ""}|${songs ?? ""}|${t.locale}`,
    };
  }
  const res = prefs?.showResolutionBadge !== false ? resolutionLabel(m.videoWidth, m.videoHeight) : null;
  const ratings = [...(showMine ? mineRuns(t, mine) : []), ...(m.communityRating ? tmdbRuns(m.communityRating) : [])];
  const facts = [...(m.year ? [plain(String(m.year))] : []), ...(minutes ? [plain(t.minutes(minutes))] : []), ...(res ? [plain(res)] : []),
    ...(m.seasonCount && t.seasons ? [plain(t.seasons(m.seasonCount))] : [])];
  const episodes = m.episodeCount && t.episodes ? [plain(t.episodes(m.episodeCount))] : []; // a row of its own: with the year and the seasons it is too long for a slab
  const age = m.ageAtRelease != null ? [plain(t.age(m.ageAtRelease))] : [];
  const score = showMine ? mine.toFixed(1) : m.communityRating ? m.communityRating.toFixed(1) : undefined;
  return {
    key: `m:${m.id}`, id: m.id, kind: e.kind, title: m.title, poster: m.posterPath ?? (m.fanartPath ? stillPoster(m.fanartPath) : typePoster(m.title, m.year ? String(m.year) : "")), blur: m.posterBlur ?? null, still: m.fanartPath ?? null,
    rating: fx ? mine : null,
    rows: [ratings, facts, episodes, age].filter((r) => r.length),
    caption: captions ? { title: m.title, sub: m.year ? String(m.year) : undefined, right: score, tier: fx && showMine ? tierIndex(mine) : 0 } : undefined,
    label: m.posterPath || !m.fanartPath || captions ? undefined : { title: m.title, sub: m.year ? String(m.year) : undefined, align: "center", lines: 3 },
    version: `m:${m.id}|${m.title}|${showMine ? mine : ""}|${m.communityRating ?? ""}|${m.year ?? ""}|${minutes}|${res}|${m.ageAtRelease ?? ""}|${m.seasonCount ?? ""}|${m.episodeCount ?? ""}|${fx}|${t.locale}`,
  };
}
