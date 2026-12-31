"use client";

import { useEffect } from "react";
import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { KINDS, type StageKind } from "../domains";
import type { UserData } from "./types";

// One film or show: its own API, what the lists already know of it, and my data.

type Kind = Extract<StageKind, "movie" | "show">;

const key = (kind: StageKind, id: string) => [KINDS[kind].one, id] as const;

/** A column that holds a JSON array, already read or not. */
export const list = (v: unknown): string[] => {
  if (Array.isArray(v)) return v as string[];
  if (typeof v !== "string") return [];
  try {
    const p: unknown = JSON.parse(v);
    return Array.isArray(p) ? (p as string[]) : [];
  } catch {
    return [];
  }
};

async function load(kind: StageKind, id: string) {
  const r = await fetch(`${KINDS[kind].api}/${id}`);
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
}

/** A row of some list: my data sits next to the rest. */
interface Row {
  id: string;
  title: string;
  isFavorite?: boolean;
  isWatched?: boolean;
  personalRating?: number | null;
  playbackPositionSeconds?: number | null;
  currentDisc?: number;
}

/** The wall already knows most of it: enough to put words on screen before the request returns. */
function fromLists(client: QueryClient, kind: Kind, id: string): (Row & { userData: UserData }) | undefined {
  let best: Row | undefined;
  for (const [, data] of client.getQueriesData({ queryKey: [KINDS[kind].list] })) {
    const rows = Array.isArray(data) ? data : (data as { items?: unknown } | undefined)?.items;
    if (!Array.isArray(rows)) continue;
    const hit = (rows as Row[]).find((r) => r?.id === id);
    if (hit?.title && (!best || Object.keys(hit).length > Object.keys(best).length)) best = hit;
  }
  if (!best) return undefined;
  const userData: UserData = {
    isPlayed: !!best.isWatched, isFavorite: !!best.isFavorite, personalRating: best.personalRating ?? null,
    playbackPositionSeconds: best.playbackPositionSeconds ?? 0, currentDisc: best.currentDisc,
  };
  return { ...best, userData };
}

export interface TitleState<T> {
  data: T | null;
  /** Only what a list knew; people and resume position are still on their way. */
  partial: boolean;
  missing: boolean;
  failed: boolean;
  retry: () => void;
}

/** `normalise` gives both sources the same shape; keep it outside the component. */
export function useTitle<T>(kind: Kind, id: string, normalise: (raw: never) => T): TitleState<T> {
  const client = useQueryClient();
  const q = useQuery<unknown, Error, T>({
    queryKey: key(kind, id),
    queryFn: () => load(kind, id),
    select: normalise as (raw: unknown) => T,
    placeholderData: () => fromLists(client, kind, id),
    retry: (n, e) => e.message !== "404" && n < 2,
  });
  return {
    data: q.data ?? null,
    partial: q.isPlaceholderData,
    missing: q.isError && q.error.message === "404",
    failed: q.isError,
    retry: () => void q.refetch(),
  };
}

/** Change my own data at once; the request that follows confirms or reverts it. */
export function patchUserData(client: QueryClient, kind: Kind, id: string, change: Partial<UserData>) {
  client.setQueryData<{ userData?: UserData | null }>(key(kind, id), (m) =>
    m && { ...m, userData: { isPlayed: false, isFavorite: false, playbackPositionSeconds: 0, ...m.userData, ...change } });
}

/** Fetch what lies left and right ahead of time, so stepping shows words at once. */
export function usePrefetch(kind: Kind, ids: (string | undefined)[]) {
  const client = useQueryClient();
  const all = ids.filter(Boolean).join(",");
  useEffect(() => {
    if (!all) return;
    const t = setTimeout(() => {
      for (const id of all.split(",")) void client.prefetchQuery({ queryKey: key(kind, id), queryFn: () => load(kind, id), staleTime: 60_000 });
    }, 500);
    return () => clearTimeout(t);
  }, [client, kind, all]);
}
