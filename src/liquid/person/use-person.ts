"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { fetchOk } from "@/components/shared/use-error-toast";
import { useLiquidStage } from "@/liquid/stage/liquid-stage";
import type { StageItem } from "@/liquid/stage/types";
import type { WallPerson } from "@/liquid/wall/items";

export interface Film {
  id: string;
  title: string;
  year?: number | null;
  posterPath?: string | null;
  posterBlur?: string | null;
  fanartPath?: string | null;
  communityRating?: number | null;
  personalRating?: number | null;
  videoWidth?: number | null;
  videoHeight?: number | null;
  role?: string | null;
  ageAtRelease?: number | null;
}

export interface Person {
  id: string;
  name: string;
  type: string;
  photoPath?: string | null;
  photoBlur?: string | null;
  fanartPath?: string | null;
  overview?: string | null;
  birthDate?: string | null;
  birthYear?: number | null;
  placeOfBirth?: string | null;
  deathDate?: string | null;
  height?: number | null;
  weight?: number | null;
  measurements?: string | null;
  cupSize?: string | null;
  whr?: number | null;
  tmdbId?: string | null;
  imdbId?: string | null;
  userData?: {
    personalRating?: number | null;
    dimensionRatings?: Record<string, number> | null;
    isFavorite?: boolean;
  } | null;
  /** Newest first, every film once. */
  movies: Film[];
}

/** Someone who both wrote and directed a film is in the credits twice. */
function mergeFilms(films: Film[]): Film[] {
  const seen = new Map<string, Film>();
  for (const f of films) {
    const had = seen.get(f.id);
    if (!had) seen.set(f.id, { ...f });
    else if (f.role && f.role !== had.role) had.role = had.role ? `${had.role} / ${f.role}` : f.role;
  }
  return [...seen.values()].sort((a, b) => (b.year ?? 0) - (a.year ?? 0));
}

async function load(id: string): Promise<Person> {
  const r = await fetch(`/api/people/${id}`);
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
}

/** The actor wall already knows the name, the photo and the rating. */
function fromLists(client: QueryClient, id: string): Person | undefined {
  for (const [, data] of client.getQueriesData({ queryKey: ["people"] })) {
    const rows = Array.isArray(data) ? data : (data as { items?: unknown } | undefined)?.items;
    if (!Array.isArray(rows)) continue;
    const p = (rows as WallPerson[]).find((r) => r?.id === id);
    if (p)
      return {
        id, name: p.name, type: p.type, photoPath: p.photoPath, photoBlur: p.photoBlur, movies: [],
        userData: { personalRating: p.personalRating ?? null, isFavorite: !!p.isFavorite },
      };
  }
  return undefined;
}

export function usePerson(id: string) {
  const client = useQueryClient();
  const q = useQuery<Person>({
    queryKey: ["person", id],
    queryFn: () => load(id),
    placeholderData: () => fromLists(client, id),
    retry: (n, e) => e.message !== "404" && n < 2,
  });
  const person = useMemo(() => (q.data?.name ? { ...q.data, movies: mergeFilms(q.data.movies ?? []) } : null), [q.data]);
  return { person, partial: q.isPlaceholderData, missing: q.isError && q.error.message === "404", failed: q.isError, retry: () => void q.refetch() };
}

type UserChange = { isFavorite?: boolean; personalRating?: number | null; dimensionRatings?: Record<string, number> | null };

/** My rating and favourite: shown at once, taken back if the request fails. */
export function usePersonUserData(id: string, onError: () => void) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (change: UserChange) =>
      fetchOk(`/api/people/${id}/user-data`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(change) }),
    onMutate: async (change) => {
      await client.cancelQueries({ queryKey: ["person", id] });
      const before = client.getQueryData<Person>(["person", id]);
      client.setQueryData<Person>(["person", id], (p) => p && { ...p, userData: { ...p.userData, ...change } });
      return before;
    },
    onError: (_e, _c, before) => {
      if (before) client.setQueryData(["person", id], before);
      onError();
    },
    onSettled: () => {
      void client.invalidateQueries({ queryKey: ["person", id] });
      void client.invalidateQueries({ queryKey: ["people"] });
    },
  });
}

/** Previous and next person of the wall this page was opened from. */
export function usePersonNeighbours(id: string) {
  const stage = useLiquidStage();
  const client = useQueryClient();
  const [pair, setPair] = useState<{ prev: StageItem | null; next: StageItem | null }>({ prev: null, next: null });
  const { sceneId, neighbours, step } = stage;
  useEffect(() => {
    if (sceneId !== id) return;
    let tries = 0;
    let timer = 0;
    const read = () => {
      const n = neighbours();
      const person = (i: StageItem | null) => (i?.kind === "person" ? i : null);
      setPair({ prev: person(n.prev), next: person(n.next) });
      if ((!n.prev || !n.next) && tries++ < 3) timer = window.setTimeout(read, 500); // that part of the wall may still be loading
    };
    read();
    return () => clearTimeout(timer);
  }, [id, sceneId, neighbours]);

  // words are there at once when stepping
  const ids = [pair.prev?.id, pair.next?.id].filter(Boolean).join(",");
  useEffect(() => {
    if (!ids) return;
    const t = setTimeout(() => {
      for (const n of ids.split(",")) void client.prefetchQuery({ queryKey: ["person", n], queryFn: () => load(n), staleTime: 60_000 });
    }, 500);
    return () => clearTimeout(t);
  }, [client, ids]);

  const go = useCallback((dir: 1 | -1) => (dir > 0 ? pair.next : pair.prev) != null && step(dir), [pair, step]);
  return { ...pair, go };
}
