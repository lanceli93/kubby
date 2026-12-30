"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { fetchOk } from "@/components/shared/use-error-toast";
import { KINDS } from "@/liquid/domains";
import { overlayOpen } from "@/liquid/scene";
import { useLiquidStage } from "@/liquid/stage/liquid-stage";
import type { StageItem } from "@/liquid/stage/types";
import type { PersonKind, WallPerson } from "@/liquid/wall/items";
import type { Bio } from "./bio";

/** A film or a show in someone's list. */
export interface Credit {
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

export interface Person extends Bio {
  id: string;
  name: string;
  photoPath?: string | null;
  photoBlur?: string | null;
  fanartPath?: string | null;
  overview?: string | null;
  userData?: {
    personalRating?: number | null;
    dimensionRatings?: Record<string, number> | null;
    isFavorite?: boolean;
  } | null;
  /** Newest first, each one once. */
  titles: Credit[];
}

/** As the two APIs send it. */
type Raw = Omit<Person, "titles"> & { movies?: Credit[]; shows?: Credit[] };

/** Someone who both wrote and directed a film is in the credits twice. */
function merge(films: Credit[]): Credit[] {
  const seen = new Map<string, Credit>();
  for (const f of films) {
    const had = seen.get(f.id);
    if (!had) seen.set(f.id, { ...f });
    else if (f.role && f.role !== had.role) had.role = had.role ? `${had.role} / ${f.role}` : f.role;
  }
  return [...seen.values()].sort((a, b) => (b.year ?? 0) - (a.year ?? 0));
}

async function load(kind: PersonKind, id: string): Promise<Raw> {
  const get = async (path = "") => {
    const r = await fetch(`${KINDS[kind].api}/${id}${path}`);
    if (!r.ok) throw new Error(String(r.status));
    return r.json();
  };
  if (kind === "person") return get();
  const [person, userData] = await Promise.all([get(), get("/user-data")]); // not in one answer for TV
  return { ...person, userData };
}

/** The actor wall already knows the name, the photo and the rating. */
function fromLists(client: QueryClient, kind: PersonKind, id: string): Raw | undefined {
  for (const [, data] of client.getQueriesData({ queryKey: [KINDS[kind].list] })) {
    const rows = Array.isArray(data) ? data : (data as { items?: unknown } | undefined)?.items;
    if (!Array.isArray(rows)) continue;
    const p = (rows as WallPerson[]).find((r) => r?.id === id);
    if (p)
      return {
        id, name: p.name, type: p.type, photoPath: p.photoPath, photoBlur: p.photoBlur,
        userData: { personalRating: p.personalRating ?? null, isFavorite: !!p.isFavorite },
      };
  }
  return undefined;
}

export function usePerson(kind: PersonKind, id: string) {
  const client = useQueryClient();
  const q = useQuery<Raw>({
    queryKey: [KINDS[kind].one, id],
    queryFn: () => load(kind, id),
    placeholderData: () => fromLists(client, kind, id),
    retry: (n, e) => e.message !== "404" && n < 2,
  });
  const person = useMemo<Person | null>(() => (q.data?.name ? { ...q.data, titles: merge(q.data.movies ?? q.data.shows ?? []) } : null), [q.data]);
  return { person, partial: q.isPlaceholderData, missing: q.isError && q.error.message === "404", failed: q.isError, retry: () => void q.refetch() };
}

type UserChange = { isFavorite?: boolean; personalRating?: number | null; dimensionRatings?: Record<string, number> | null };

/** My rating and favourite: shown at once, taken back if the request fails. */
export function usePersonUserData(kind: PersonKind, id: string, onError: () => void) {
  const client = useQueryClient();
  const { api, one, list } = KINDS[kind];
  const key = [one, id];
  return useMutation({
    mutationFn: (change: UserChange) =>
      fetchOk(`${api}/${id}/user-data`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(change) }),
    onMutate: async (change) => {
      await client.cancelQueries({ queryKey: key });
      const before = client.getQueryData<Raw>(key);
      client.setQueryData<Raw>(key, (p) => p && { ...p, userData: { ...p.userData, ...change } });
      return before;
    },
    onError: (_e, _c, before) => {
      if (before) client.setQueryData(key, before);
      onError();
    },
    onSettled: () => {
      void client.invalidateQueries({ queryKey: key });
      void client.invalidateQueries({ queryKey: [list] });
    },
  });
}

/** Previous and next person of the wall this page was opened from. */
export function usePersonNeighbours(kind: PersonKind, id: string) {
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
      const person = (i: StageItem | null) => (i?.kind === kind ? i : null);
      setPair({ prev: person(n.prev), next: person(n.next) });
      if ((!n.prev || !n.next) && tries++ < 3) timer = window.setTimeout(read, 500); // that part of the wall may still be loading
    };
    read();
    return () => clearTimeout(timer);
  }, [kind, id, sceneId, neighbours]);

  // words are there at once when stepping
  const ids = [pair.prev?.id, pair.next?.id].filter(Boolean).join(",");
  useEffect(() => {
    if (!ids) return;
    const t = setTimeout(() => {
      for (const n of ids.split(",")) void client.prefetchQuery({ queryKey: [KINDS[kind].one, n], queryFn: () => load(kind, n), staleTime: 60_000 });
    }, 500);
    return () => clearTimeout(t);
  }, [client, kind, ids]);

  const go = useCallback((dir: 1 | -1) => (dir > 0 ? pair.next : pair.prev) != null && step(dir), [pair, step]);
  return { ...pair, go };
}

/** Arrows step through the wall, Esc leaves. */
export function usePersonKeys(back: () => void, go: (dir: 1 | -1) => void) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || overlayOpen()) return;
      if ((e.target as HTMLElement).closest?.("input, textarea, select, [contenteditable]")) return;
      if (e.key === "Escape") back();
      else if (e.key === "ArrowRight") go(1);
      else if (e.key === "ArrowLeft") go(-1);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [back, go]);
}
