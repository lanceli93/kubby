"use client";

import { useEffect } from "react";
import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import type { Movie, UserData } from "./types";

const key = (id: string) => ["movie", id] as const;

const list = (v: unknown): string[] => {
  if (Array.isArray(v)) return v as string[];
  if (typeof v !== "string") return [];
  try {
    const p: unknown = JSON.parse(v);
    return Array.isArray(p) ? (p as string[]) : [];
  } catch {
    return [];
  }
};

/** Same shape whether it comes from the film's own API or from a row of some list. */
function normalise(raw: Partial<Movie> & { id: string; title: string }): Movie {
  return {
    ...raw,
    genres: list(raw.genres), studios: list(raw.studios), tags: list(raw.tags),
    discs: raw.discs ?? [], cast: raw.cast ?? [], directors: raw.directors ?? [], allPeople: raw.allPeople ?? [],
    userData: raw.userData ?? null,
  };
}

async function load(id: string): Promise<Movie> {
  const r = await fetch(`/api/movies/${id}`);
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
}

type Row = Partial<Movie> & { id: string; title: string; isFavorite?: boolean; isWatched?: boolean; personalRating?: number | null; playbackPositionSeconds?: number | null; currentDisc?: number };

/** The wall already knows most of a film: enough to put words on screen before the request returns. */
function fromLists(client: QueryClient, id: string): Movie | undefined {
  let best: Row | undefined;
  for (const [, data] of client.getQueriesData({ queryKey: ["movies"] })) {
    const rows = Array.isArray(data) ? data : (data as { items?: unknown } | undefined)?.items;
    if (!Array.isArray(rows)) continue;
    const hit = (rows as Row[]).find((r) => r?.id === id);
    if (hit && (!best || Object.keys(hit).length > Object.keys(best).length)) best = hit;
  }
  if (!best) return undefined;
  const userData: UserData = {
    isPlayed: !!best.isWatched, isFavorite: !!best.isFavorite, personalRating: best.personalRating ?? null,
    playbackPositionSeconds: best.playbackPositionSeconds ?? 0, currentDisc: best.currentDisc,
  };
  return normalise({ ...best, userData });
}

export interface MovieState {
  movie: Movie | null;
  /** Only what a list knew; people and resume position are still on their way. */
  partial: boolean;
  missing: boolean;
  failed: boolean;
  retry: () => void;
}

export function useMovie(id: string): MovieState {
  const client = useQueryClient();
  const q = useQuery<Movie>({
    queryKey: key(id),
    queryFn: () => load(id),
    select: normalise,
    placeholderData: () => fromLists(client, id),
    retry: (n, e) => e.message !== "404" && n < 2,
  });
  return {
    movie: q.data ?? null,
    partial: q.isPlaceholderData,
    missing: q.isError && q.error.message === "404",
    failed: q.isError,
    retry: () => void q.refetch(),
  };
}

/** Change my own data at once; the request that follows confirms or reverts it. */
export function patchUserData(client: QueryClient, id: string, change: Partial<UserData>) {
  client.setQueryData<Movie>(key(id), (m) =>
    m && { ...m, userData: { isPlayed: false, isFavorite: false, playbackPositionSeconds: 0, ...m.userData, ...change } });
}

/** Fetch the films left and right ahead of time, so stepping shows words at once. */
export function usePrefetchMovies(ids: (string | undefined)[]) {
  const client = useQueryClient();
  const all = ids.filter(Boolean).join(",");
  useEffect(() => {
    if (!all) return;
    const t = setTimeout(() => {
      for (const id of all.split(",")) void client.prefetchQuery({ queryKey: key(id), queryFn: () => load(id), staleTime: 60_000 });
    }, 500);
    return () => clearTimeout(t);
  }, [client, all]);
}
