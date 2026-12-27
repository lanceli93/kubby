"use client";

import { useCallback, useMemo, useState } from "react";
import { keepPreviousData, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { useUserPreferences } from "@/hooks/use-user-preferences";
import { movieParams, peopleParams, type WallQuery } from "./query";
import { toItem, type ItemText, type WallEntry, type WallMovie, type WallPerson } from "./items";
import type { StageItem } from "../stage/types";

interface Page<T> {
  items: T[];
  totalCount: number;
}

const PAGE = 100;
/** Pages kept subscribed at once; older ones stay in the query cache. */
const LIVE_PAGES = 6;

async function getJson<T>(url: string): Promise<T> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return r.json();
}

const pageUrl = (q: WallQuery, page: number) => {
  const people = q.tab === "actors";
  const p = people ? peopleParams(q) : movieParams(q);
  p.set("offset", String(page * PAGE));
  if (!people) p.set("limit", String(PAGE));
  return `/api/${people ? "people" : "movies"}?${p}`;
};
/** Starts with ["movies"] / ["people"], so every existing invalidation reaches the wall. */
const pageKey = (q: WallQuery, page: number) => [q.tab === "actors" ? "people" : "movies", "wall", pageUrl(q, page)] as const;

export interface WallData {
  /** Identity of the order: changes when tiles should glide to new places. */
  key: string;
  /** Number of continue-watching cards that come first. */
  lead: number;
  count: number;
  /** Favourite people after favourite films. */
  second: number;
  /** One block per library; then `count` is what the blocks show together. */
  groups?: { id: string; name: string; total: number; count: number; feature: boolean }[];
  /** Films in the whole list when `count` is not that. */
  total?: number;
  item: (index: number) => StageItem | null;
  entry: (index: number) => WallEntry | null;
  indexOf: (id: string) => number;
  request: (index: number) => void;
}

export interface WallDataState {
  data: WallData | null;
  /** First load of anything. */
  loading: boolean;
  /** The next list is on its way; the old one is still shown. */
  refreshing: boolean;
  error: boolean;
  retry: () => void;
}

export interface WallGroups {
  libraries: { id: string; name: string }[];
  /** Start every block with a large still. */
  feature: boolean;
  capacity: number;
}

/** The film a library opens with: one of its best, another one every day, unseen ones first. */
function featured(films: WallMovie[], skip: Set<string>): WallMovie | null {
  const score = (m: WallMovie) => (m.personalRating || m.communityRating || 5) + (m.isFavorite ? 1 : 0) + (m.isWatched ? 0 : 0.7);
  const own = films.filter((m) => m.fanartPath);
  const fresh = own.filter((m) => !skip.has(m.title));
  const best = (fresh.length ? fresh : own).sort((a, b) => score(b) - score(a)).slice(0, 7);
  return best[Math.floor(Date.now() / 864e5) % Math.max(best.length, 1)] ?? null;
}

const LOCAL_SORT: Record<string, (m: WallMovie) => number | string> = {
  title: (m) => m.title,
  rating: (m) => m.communityRating ?? -1,
  personalRating: (m) => m.personalRating ?? -1,
  releaseDate: (m) => m.year ?? 0,
  resolution: (m) => m.videoWidth ?? 0,
};

export function useWallData(q: WallQuery, leadMax: number, groups: WallGroups | null, captions: boolean): WallDataState {
  const locale = useLocale();
  const t = useTranslations("wall");
  const { data: prefs } = useUserPreferences();
  const client = useQueryClient();
  const text = useMemo<ItemText>(
    () => ({
      locale,
      mine: t("mine"),
      minutes: (n) => t("minutes", { count: n }),
      left: (n) => t("minutesLeft", { count: n }),
      films: (n) => t("films", { count: n }),
      age: (n) => t("atAge", { age: n }),
    }),
    [locale, t],
  );

  const paged = q.tab === "all" || q.tab === "actors";
  const plainAll = q.tab === "all" && !q.personId && !q.search && !q.libraryId && !q.studio && !q.genres.length && !q.tags.length && !q.years.length;
  const blocks = plainAll && groups && groups.libraries.length > 1 ? groups : null;
  const wantLead = plainAll || q.tab === "continue";

  // ── continue watching
  const cont = useQuery<WallMovie[]>({
    queryKey: ["movies", "continue-watching"],
    queryFn: () => getJson("/api/movies?filter=continue-watching"),
    enabled: wantLead,
  });

  // ── favourites: the API returns them whole and searches films (cast included); sorting happens here
  const favMovies = useQuery<WallMovie[]>({
    queryKey: ["movies", "favorites", "wall", q.libraryId, q.search],
    queryFn: () => getJson(`/api/movies?filter=favorites&limit=5000${q.libraryId ? `&libraryId=${q.libraryId}` : ""}${q.search ? `&deep=1&search=${encodeURIComponent(q.search)}` : ""}`),
    enabled: q.tab === "favorites",
    placeholderData: keepPreviousData,
  });
  const favPeople = useQuery<WallPerson[]>({
    queryKey: ["people", "favorites", "wall", q.libraryId],
    queryFn: () => getJson(`/api/people?filter=favorites&limit=5000${q.libraryId ? `&libraryId=${q.libraryId}` : ""}`),
    enabled: q.tab === "favorites",
    placeholderData: keepPreviousData,
  });

  // ── everything else: sparse pages, fetched where the wall is looking
  const listKey = blocks ? `blocks|${q.sort}|${q.order}|${q.dimension}` : paged ? pageKey(q, 0)[2] : `${q.tab}|${q.libraryId}|${q.search}|${q.sort}|${q.order}`;
  const [wanted, setWanted] = useState<{ key: string; pages: number[] }>({ key: listKey, pages: [0] });
  const pages = wanted.key === listKey ? wanted.pages : [0];
  const results = useQueries({
    queries: paged && !blocks
      ? pages.map((n) => ({ queryKey: pageKey(q, n), queryFn: () => getJson<Page<WallMovie | WallPerson>>(pageUrl(q, n)) }))
      : [],
  });
  const shelves = useQueries({
    queries: (blocks?.libraries ?? []).map((l) => {
      const own = { ...q, libraryId: l.id };
      return { queryKey: pageKey(own, 0), queryFn: () => getJson<Page<WallMovie>>(pageUrl(own, 0)) };
    }),
  });
  const first = results[pages.indexOf(0)] ?? results[0];

  const request = useCallback(
    (page: number) => {
      // Called from the frame loop for every empty tile on screen, and from detail
      // pages (previous / next) when this component is gone: hence the direct fetch.
      void client.prefetchQuery({ queryKey: pageKey(q, page), queryFn: () => getJson(pageUrl(q, page)) });
      setWanted((w) => {
        const cur = w.key === listKey ? w.pages : [0];
        if (cur.includes(page)) return w;
        const keep = cur.filter((n) => n !== 0).slice(-(LIVE_PAGES - 2));
        return { key: listKey, pages: [0, ...keep, page] };
      });
    },
    [listKey, client, q],
  );

  // items are rebuilt only when their row or the words change
  const cache = useMemo(() => {
    void text;
    void prefs;
    void captions;
    return new WeakMap<object, StageItem>();
  }, [text, prefs, captions]);

  const ready = blocks ? shelves.every((x) => x.data) && !cont.isPending : paged ? !!first?.data && (!wantLead || !cont.isPending) : q.tab === "continue" ? !cont.isPending : !!favMovies.data && !!favPeople.data;
  const error = blocks ? shelves.some((x) => x.isError) : paged ? !!first?.isError : q.tab === "continue" ? cont.isError : favMovies.isError || favPeople.isError;
  const loaded = results.map((r) => r.data);
  const shelved = shelves.map((r) => r.data);
  const shelfStamp = useStamp(shelved);

  // useQueries returns a new array every render; key the memo on the page objects themselves
  const stamp = useStamp(loaded);
  const data = useMemo<WallData | null>(() => {
    if (!ready || error) return null;
    const lead: WallEntry[] = wantLead ? (cont.data ?? []).map((movie) => ({ kind: "movie", section: "continue", movie })) : [];
    const make = (e: WallEntry): StageItem => {
      const raw = e.kind === "movie" ? e.movie : e.person;
      let it = cache.get(raw);
      if (!it) cache.set(raw, (it = toItem(e, text, prefs, captions)));
      return it;
    };
    const build = (o: { key: string; lead: number; count: number; second: number; entry: WallData["entry"]; all: () => Iterable<[number, WallEntry]>; request?: WallData["request"] }): WallData => ({
      key: o.key, lead: o.lead, count: o.count, second: o.second, entry: o.entry,
      item: (i) => {
        const e = o.entry(i);
        return e && make(e);
      },
      indexOf: (id) => {
        let hit = -1;
        for (const [i, e] of o.all()) if ((e.kind === "movie" ? e.movie.id : e.person.id) === id) {
          if (i >= o.lead) return i; // prefer the poster over the continue-watching card
          hit = i;
        }
        return hit;
      },
      request: o.request ?? (() => {}),
    });

    if (q.tab === "continue") return build({ key: "continue", lead: 0, count: lead.length, second: 0, entry: (i) => lead[i] ?? null, all: () => lead.entries() });

    if (q.tab === "favorites") {
      const needle = q.search.trim().toLowerCase();
      const by = LOCAL_SORT[q.sort];
      const dir = q.order === "asc" ? 1 : -1;
      let films = favMovies.data ?? [];
      if (by) films = [...films].sort((a, b) => {
        const x = by(a);
        const y = by(b);
        return dir * (typeof x === "string" ? x.localeCompare(y as string, locale) : x - (y as number));
      });
      else if (q.order === "asc") films = [...films].reverse();
      const people = (favPeople.data ?? []).filter((p) => !needle || p.name.toLowerCase().includes(needle));
      const all: WallEntry[] = [
        ...films.map((movie): WallEntry => ({ kind: "movie", section: "grid", movie })),
        ...people.map((person): WallEntry => ({ kind: "person", section: "grid", person })),
      ];
      return build({ key: listKey, lead: 0, count: films.length, second: people.length, entry: (i) => all[i] ?? null, all: () => all.entries() });
    }

    const row = lead.slice(0, leadMax);
    const n = row.length;
    if (blocks) {
      const seen = new Set(row.map((e) => (e.kind === "movie" ? e.movie.title : ""))); // not twice on one page
      const parts = blocks.libraries.flatMap((l, k) => {
        const page = shelved[k];
        if (!page?.items.length) return [];
        const top = blocks.feature ? featured(page.items, seen) : null;
        if (top) seen.add(top.title);
        const rest = page.items.filter((m) => m !== top).slice(0, blocks.capacity - (top ? 1 : 0));
        const list: WallEntry[] = [
          ...(top ? [{ kind: "movie" as const, section: "feature" as const, movie: top }] : []),
          ...rest.map((movie): WallEntry => ({ kind: "movie", section: "grid", movie })),
        ];
        return [{ group: { id: l.id, name: l.name, total: page.totalCount, count: list.length, feature: !!top }, list }];
      });
      const all = [...row, ...parts.flatMap((p) => p.list)];
      return {
        ...build({ key: `${listKey}|${blocks.feature}|${blocks.capacity}`, lead: n, count: all.length - n, second: 0, entry: (i) => all[i] ?? null, all: () => all.entries() }),
        groups: parts.map((p) => p.group), total: parts.reduce((a, p) => a + p.group.total, 0),
      };
    }
    const byPage = new Map(pages.map((p, k) => [p, loaded[k]]));
    const wrap = (raw: WallMovie | WallPerson): WallEntry =>
      q.tab === "actors" ? { kind: "person", section: "grid", person: raw as WallPerson } : { kind: "movie", section: "grid", movie: raw as WallMovie };
    const cached = (p: number) => byPage.get(p) ?? client.getQueryData<Page<WallMovie | WallPerson>>(pageKey(q, p));
    return build({
      key: listKey, lead: n, count: first!.data!.totalCount, second: 0,
      entry: (i) => {
        if (i < n) return row[i];
        const k = i - n;
        const raw = cached(Math.floor(k / PAGE))?.items[k % PAGE];
        return raw ? wrap(raw) : null;
      },
      *all() {
        yield* row.entries();
        const total = Math.ceil(first!.data!.totalCount / PAGE);
        for (let p = 0; p < total; p++) {
          const items = cached(p)?.items ?? [];
          for (let k = 0; k < items.length; k++) yield [n + p * PAGE + k, wrap(items[k])];
        }
      },
      request: (i) => {
        if (i >= n) request(Math.floor((i - n) / PAGE));
      },
    });
    // `stamp` stands for `loaded`
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, error, stamp, shelfStamp, blocks, cont.data, favMovies.data, favPeople.data, cache, listKey, leadMax, wantLead]);

  const [shown, setShown] = useState<WallData | null>(null);
  if (data && data !== shown) setShown(data);

  return {
    data: data ?? shown,
    loading: !data && !shown && !error,
    refreshing: !data && !error,
    error,
    retry: () => {
      void client.invalidateQueries({ queryKey: ["movies"] });
      void client.invalidateQueries({ queryKey: ["people"] });
    },
  };
}

/** A number that changes whenever any element of the array does. */
function useStamp(list: unknown[]): number {
  const [state, set] = useState({ list, n: 0 });
  if (state.list.length !== list.length || state.list.some((v, i) => v !== list[i])) {
    const next = { list, n: state.n + 1 };
    set(next);
    return next.n;
  }
  return state.n;
}
