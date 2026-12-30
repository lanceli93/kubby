"use client";

import { useQueries, useQuery, type QueryClient, type UseQueryResult } from "@tanstack/react-query";
import { fetchJsonOrThrow } from "@/lib/photos/fetch-json";
import type { PhotoItem, Scope } from "./types";

// The timeline is known completely from the start: how many photos every month
// has and their proportions (GET /api/photos/months). So the page is laid out
// once, at its final height, and any stretch of it can be loaded in any order.

interface StoredMonth {
  month: string;
  ratios: number[];
  /** Photos after `cursor`; `count` shrinks when photos are deleted. */
  pages: { cursor: string; count: number }[];
}

export interface Month {
  /** "2024-05" */
  key: string;
  /** Position of its first photo in the whole timeline. */
  from: number;
  count: number;
}

export interface Page {
  from: number;
  count: number;
  cursor: string;
}

export interface Timeline {
  total: number;
  months: Month[];
  /** width / height × 100, 0 = unknown. */
  ratios: number[];
  pages: Page[];
}

const scopeKey = (s: Scope) => (s.albumId ? `album:${s.albumId}` : s.libraryId ? `library:${s.libraryId}` : "all");
const monthsKey = (s: Scope) => ["photos", scopeKey(s), "months"] as const;

const withScope = (s: Scope, p: Record<string, string>) => {
  if (s.libraryId) p.libraryId = s.libraryId;
  if (s.albumId) p.albumId = s.albumId;
  return new URLSearchParams(p);
};

async function loadMonths(s: Scope): Promise<StoredMonth[]> {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const d = await fetchJsonOrThrow<{ pageSize: number; months: { month: string; ratios: number[]; pages: string[] }[] }>(`/api/photos/months?${withScope(s, { tz })}`);
  return d.months.map((m) => ({
    month: m.month,
    ratios: m.ratios,
    pages: m.pages.map((cursor, i) => ({ cursor, count: Math.min(d.pageSize, m.ratios.length - i * d.pageSize) })),
  }));
}

function flatten(stored: StoredMonth[]): Timeline {
  const months: Month[] = [];
  const pages: Page[] = [];
  const ratios: number[] = [];
  for (const m of stored) {
    months.push({ key: m.month, from: ratios.length, count: m.ratios.length });
    let from = ratios.length;
    for (const p of m.pages) {
      pages.push({ from, ...p });
      from += p.count;
    }
    for (const r of m.ratios) ratios.push(r);
  }
  return { total: ratios.length, months, ratios, pages };
}

export function useTimeline(s: Scope) {
  return useQuery({ queryKey: monthsKey(s), queryFn: () => loadMonths(s), select: flatten });
}

const pageQuery = (s: Scope, p: Page | StoredMonth["pages"][number]) => ({
  queryKey: ["photos", scopeKey(s), "page", p.cursor, p.count] as const,
  queryFn: async ({ signal }: { signal?: AbortSignal }) => {
    const params = withScope(s, { limit: String(p.count) });
    if (p.cursor) params.set("cursor", p.cursor);
    return (await fetchJsonOrThrow<{ items: PhotoItem[] }>(`/api/photos?${params}`, { signal })).items;
  },
  staleTime: 5 * 60_000,
  gcTime: 20 * 60_000,
});

/** Index of the page that holds photo `i`. */
function pageAt(pages: Page[], i: number) {
  let a = 0;
  let b = pages.length - 1;
  while (a < b) {
    const m = (a + b + 1) >> 1;
    if (pages[m].from <= i) a = m;
    else b = m - 1;
  }
  return a;
}

const data = (rs: UseQueryResult<PhotoItem[]>[]) => rs.map((r) => r.data);

/** Photos `from`…`to` (exclusive), as far as they are here. `load` off: only what is in the cache. */
export function usePhotos(s: Scope, tl: Timeline | undefined, from: number, to: number, load = true): (i: number) => PhotoItem | undefined {
  const pages = tl && to > from ? tl.pages.slice(pageAt(tl.pages, from), pageAt(tl.pages, to - 1) + 1) : [];
  const got = useQueries({ queries: pages.map((p) => ({ ...pageQuery(s, p), enabled: load })), combine: data });
  return (i) => {
    const k = pages.findIndex((p) => i >= p.from && i < p.from + p.count);
    return k < 0 ? undefined : got[k]?.[i - pages[k].from];
  };
}

/** Every photo from `a` to `b` (inclusive), loading what is missing. */
export async function photosBetween(qc: QueryClient, s: Scope, tl: Timeline, a: number, b: number): Promise<PhotoItem[]> {
  const pages = tl.pages.slice(pageAt(tl.pages, a), pageAt(tl.pages, b) + 1);
  const lists = await Promise.all(pages.map((p) => qc.ensureQueryData(pageQuery(s, p))));
  return lists.flatMap((l, k) => l.filter((_, i) => pages[k].from + i >= a && pages[k].from + i <= b));
}

/** Position of a photo among the pages in the cache, or -1. */
export function findLoaded(qc: QueryClient, s: Scope, tl: Timeline, id: string): number {
  for (const p of tl.pages) {
    const k = qc.getQueryData<PhotoItem[]>(pageQuery(s, p).queryKey)?.findIndex((x) => x.id === id) ?? -1;
    if (k >= 0) return p.from + k;
  }
  return -1;
}

/** The same for a photo opened by its address: the date leads to the page. -1 = not in this timeline. */
export async function locate(qc: QueryClient, s: Scope, tl: Timeline, id: string): Promise<number> {
  const here = findLoaded(qc, s, tl, id);
  if (here >= 0 || !tl.pages.length) return here;
  const { takenAt } = await fetchJsonOrThrow<{ takenAt: number }>(`/api/photos/${id}`);
  const after = (cursor: string) => {
    if (!cursor) return true;
    const k = cursor.lastIndexOf("_");
    const t = Number(cursor.slice(0, k));
    return takenAt < t || (takenAt === t && id < cursor.slice(k + 1));
  };
  let a = 0;
  let b = tl.pages.length - 1;
  while (a < b) {
    const m = (a + b + 1) >> 1;
    if (after(tl.pages[m].cursor)) a = m;
    else b = m - 1;
  }
  const list = await qc.ensureQueryData(pageQuery(s, tl.pages[a]));
  const k = list.findIndex((x) => x.id === id);
  return k < 0 ? -1 : tl.pages[a].from + k;
}

/**
 * Takes photos out of the timeline that is on screen without loading it again:
 * the rest closes up in the same frame. Every other timeline is refetched.
 */
export function dropPhotos(qc: QueryClient, s: Scope, ids: ReadonlySet<string>) {
  const stored = qc.getQueryData<StoredMonth[]>(monthsKey(s));
  let left = ids.size;
  if (stored) {
    const next = stored
      .map((m) => {
        const ratios: number[] = [];
        let at = 0;
        const pages = m.pages
          .map((p) => {
            const items = qc.getQueryData<PhotoItem[]>(pageQuery(s, p).queryKey);
            const own = m.ratios.slice(at, at + p.count);
            at += p.count;
            const gone = items?.filter((x) => ids.has(x.id)).length ?? 0;
            if (!items || !gone) {
              ratios.push(...own);
              return p;
            }
            left -= gone;
            ratios.push(...own.filter((_, i) => !items[i] || !ids.has(items[i].id)));
            const rest = { cursor: p.cursor, count: p.count - gone };
            qc.setQueryData(pageQuery(s, rest).queryKey, items.filter((x) => !ids.has(x.id)));
            return rest;
          })
          .filter((p) => p.count > 0);
        return { month: m.month, ratios, pages };
      })
      .filter((m) => m.ratios.length > 0);
    if (!left) qc.setQueryData(monthsKey(s), next);
  }
  const mine = scopeKey(s);
  void qc.invalidateQueries({ queryKey: ["photos"], predicate: (q) => left > 0 || q.queryKey[1] !== mine });
}
