"use client";

import { useQuery } from "@tanstack/react-query";
import { KINDS } from "@/liquid/domains";
import type { TitleKind, WallMovie } from "@/liquid/wall/items";
import type { Movie } from "./types";

export type Reason = { kind: "director" } | { kind: "person"; name: string } | { kind: "genre"; name: string } | { kind: "new" };
export interface Related {
  film: WallMovie;
  why: Reason;
}
type Row = WallMovie & { genres?: string | string[] | null };

const LIMIT = 24;

const genresOf = (r: Row): string[] => {
  if (Array.isArray(r.genres)) return r.genres;
  try {
    return r.genres ? (JSON.parse(r.genres) as string[]) : [];
  } catch {
    return [];
  }
};

/** What two titles can have in common. */
type Subject = Pick<Movie, "id" | "mediaLibraryId" | "directors" | "cast" | "genres" | "year">;

async function find(kind: TitleKind, movie: Subject): Promise<Related[]> {
  const ask = async (extra: Record<string, string>): Promise<Row[]> => {
    const p = new URLSearchParams({ exclude: movie.id, ...(movie.mediaLibraryId ? { libraryId: movie.mediaLibraryId } : {}), ...extra });
    const r = await fetch(`${KINDS[kind].api}?${p}`);
    if (!r.ok) throw new Error("related");
    return r.json();
  };
  const directors = movie.directors.slice(0, 2);
  const actors = movie.cast.slice(0, 5);
  const genres = movie.genres.slice(0, 4);
  const [byDirector, byActor, byGenre] = await Promise.all([
    Promise.all(directors.map((d) => ask({ personId: d.id, limit: "24", sort: "releaseDate" }))),
    Promise.all(actors.map((a) => ask({ personId: a.id, limit: "24", sort: "releaseDate" }))),
    genres.length ? ask({ genres: genres.join(","), limit: "120", sort: "rating" }) : Promise.resolve([]),
  ]);

  const found = new Map<string, { row: Row; score: number; why: Reason }>();
  const add = (row: Row, points: number, why: Reason) => {
    const e = found.get(row.id);
    if (e) e.score += points; // the strongest tie came first and keeps the caption
    else found.set(row.id, { row, score: points, why });
  };
  for (const l of byDirector) for (const r of l) add(r, 6, { kind: "director" });
  byActor.forEach((l, i) => l.forEach((r) => add(r, 4 - i * 0.4, { kind: "person", name: actors[i].name })));
  for (const r of byGenre) {
    const shared = genresOf(r).filter((g) => movie.genres.includes(g));
    if (shared.length) add(r, shared.length, { kind: "genre", name: shared[0] });
  }
  if (!found.size) return (await ask({ limit: "18" })).map((film) => ({ film, why: { kind: "new" } }));
  for (const e of found.values()) {
    e.score += (e.row.personalRating ?? e.row.communityRating ?? 5) / 8;
    if (e.row.year && movie.year) e.score -= Math.min(Math.abs(e.row.year - movie.year) / 40, 0.8);
  }
  return [...found.values()].sort((a, b) => b.score - a.score).slice(0, LIMIT).map(({ row, why }) => ({ film: row, why }));
}

/** Same director first, then shared actors, then shared genres. */
export function useRelated(kind: TitleKind, movie: Subject | null, ready: boolean) {
  return useQuery({
    queryKey: [KINDS[kind].list, "related", movie?.id],
    queryFn: () => find(kind, movie!),
    enabled: !!movie && ready,
    staleTime: 5 * 60_000,
  });
}
