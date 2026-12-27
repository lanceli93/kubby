"use client";

import { useEffect, useMemo, useRef } from "react";
import { keepPreviousData, useInfiniteQuery, useIsMutating, useQuery, useQueryClient } from "@tanstack/react-query";
import { isPaged, type Category, type SearchResults } from "./types";

const getJson = async (url: string) => {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`search failed: ${r.status}`);
  return r.json();
};

function fetchResults(q: string, category: Category, libraryId: string, offset: number): Promise<SearchResults> {
  const p = new URLSearchParams({ q });
  if (category !== "all") p.set("category", category);
  if (libraryId) p.set("libraryId", libraryId);
  if (offset) p.set("offset", String(offset));
  return getJson(`/api/search?${p}`);
}

/**
 * `all` answers every category at once (first rows and totals) and keeps the
 * counts in the bar; opening a category pages through the full list.
 */
export function useSearch(q: string, category: Category, libraryId: string) {
  const client = useQueryClient();
  const all = useQuery({
    queryKey: ["search", q, "all", libraryId],
    queryFn: () => fetchResults(q, "all", libraryId, 0),
    enabled: !!q,
    placeholderData: keepPreviousData,
  });

  const paged = useInfiniteQuery({
    queryKey: ["search", q, "pages", category, libraryId],
    queryFn: ({ pageParam }) => fetchResults(q, category, libraryId, pageParam),
    initialPageParam: 0,
    getNextPageParam: (_last, pages) => {
      if (!isPaged(category)) return undefined;
      const loaded = pages.reduce((n, p) => n + p[category].items.length, 0);
      return loaded < (pages.at(-1)?.[category].totalCount ?? 0) ? loaded : undefined;
    },
    enabled: !!q && category !== "all",
  });

  // Until the full list arrives, show what `all` already found.
  const pages = paged.data?.pages;
  const results = useMemo<SearchResults | undefined>(() => {
    if (category === "all" || !pages?.length) return all.data;
    if (!isPaged(category)) return pages[0];
    return { ...pages[0], [category]: { items: pages.flatMap((p) => p[category].items as unknown[]), totalCount: pages.at(-1)![category].totalCount } } as SearchResults;
  }, [category, pages, all.data]);

  // Ratings, edits and deletes from the item menu all go through mutations:
  // once they settle, read the list again.
  const writing = useIsMutating() > 0;
  const wrote = useRef(false);
  useEffect(() => {
    if (writing) wrote.current = true;
    else if (wrote.current) {
      wrote.current = false;
      void client.invalidateQueries({ queryKey: ["search"], predicate: (query) => query.queryKey[1] !== "picks" });
    }
  }, [writing, client]);

  return {
    results: q ? results : undefined,
    counts: q ? all.data : undefined,
    pending: !!q && (all.isFetching || paged.isFetching),
    failed: all.isError,
    /** The rows on screen belong to this query, not to the previous one. */
    settled: !all.isPlaceholderData && !!all.data,
    more: paged.hasNextPage && !paged.isFetchingNextPage ? () => void paged.fetchNextPage() : undefined,
    loadingMore: paged.isFetchingNextPage,
  };
}
