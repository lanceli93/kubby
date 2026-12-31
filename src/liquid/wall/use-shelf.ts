"use client";

import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { DOMAINS } from "../domains";
import { stillPoster } from "../stage/type-poster";
import { useWallDomain, useWallWords } from "./domain";
import type { WallBox } from "./items";
import { EVERY } from "./query";

/** All films first, then every library. */
export type Shelf = readonly WallBox[];

interface Row {
  id: string;
  name: string;
  count: number;
  posters: string[];
  cover: string | null;
}

/** null while loading; empty with fewer than two libraries of this domain: then there is nothing to choose. */
export function useShelf(): Shelf | null {
  const t = useWallWords();
  const domain = useWallDomain();
  const { data, isError } = useQuery<Row[]>({
    queryKey: ["libraries", "shelf", DOMAINS[domain.id].library], // refreshed together with the libraries
    queryFn: async () => {
      const r = await fetch(domain.shelf);
      if (!r.ok) throw new Error(String(r.status));
      return r.json();
    },
  });
  return useMemo(() => {
    if (!data) return isError ? [] : null;
    if (data.length < 2) return [];
    // one from each library, not the ones their own boxes show in front
    const mixed = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 0].flatMap((k) => data.flatMap((l) => l.posters[k] ?? []));
    return [
      { id: EVERY, name: t("allFilms"), count: data.reduce((n, l) => n + l.count, 0), posters: mixed },
      ...data.map((l) => ({ id: l.id, name: l.name, count: l.count, posters: l.cover ? [stillPoster(l.cover), ...l.posters] : l.posters })),
    ];
  }, [data, isError, t]);
}

/** Prefer posters that are not on the same page already; a small library shows what it has. */
export function withoutListed(b: WallBox, listed: ReadonlySet<string>, want: number): WallBox {
  const fresh = b.posters.filter((p) => !listed.has(p));
  return { ...b, posters: [...fresh, ...b.posters.filter((p) => listed.has(p))].slice(0, want) };
}
