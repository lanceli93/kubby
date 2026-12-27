"use client";

import { useCallback, useMemo, useState } from "react";
import { keepPreviousData, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { useUserPreferences } from "@/hooks/use-user-preferences";
import { EVERY, libraryOf, movieParams, peopleParams, type WallQuery } from "./query";
import { boxItem, toItem, type ItemText, type WallEntry, type WallMovie, type WallPerson } from "./items";
import { featureBlock, type FeatureShape } from "./layout";
import type { StageItem } from "../stage/types";
import type { Shelf } from "./use-shelf";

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
  /** The items are libraries. */
  shelf?: boolean;
  /** Large stills stand between the posters. */
  features?: boolean;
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
  /** Get the first films of a library ready while the pointer is on its box. Resolves to their posters. */
  warm: (libraryId: string) => Promise<string[]>;
}

const score = (m: WallMovie) => (m.personalRating || m.communityRating || 5) + (m.isFavorite ? 1 : 0) + (m.isWatched ? 0 : 0.7);

/** The film a library opens with: one of its best, another one every day, unseen ones first, none that waits in "continue". Index or -1. */
function opener(films: WallMovie[], skip: Set<string>): number {
  const own = films.map((m, i) => ({ m, i })).filter(({ m }) => m.fanartPath);
  const fresh = own.filter(({ m }) => !skip.has(m.id));
  const best = (fresh.length ? fresh : own).sort((a, b) => score(b.m) - score(a.m)).slice(0, 7);
  return best[Math.floor(Date.now() / 864e5) % Math.max(best.length, 1)]?.i ?? -1;
}

const LOCAL_SORT: Record<string, (m: WallMovie) => number | string> = {
  title: (m) => m.title,
  rating: (m) => m.communityRating ?? -1,
  personalRating: (m) => m.personalRating ?? -1,
  releaseDate: (m) => m.year ?? 0,
  resolution: (m) => m.videoWidth ?? 0,
};

export function useWallData(q: WallQuery, leadMax: number, shape: FeatureShape, shelf: Shelf | null, waiting: boolean): WallDataState {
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

  const lib = libraryOf(q);
  const boxes = shelf !== null;
  const paged = !boxes && !waiting && (q.tab === "all" || q.tab === "actors");
  const plainAll = q.tab === "all" && !q.personId && !q.search && !q.studio && !q.genres.length && !q.tags.length && !q.years.length;
  const wantLead = (plainAll && !lib) || q.tab === "continue";

  // ── continue watching
  const cont = useQuery<WallMovie[]>({
    queryKey: ["movies", "continue-watching"],
    queryFn: () => getJson("/api/movies?filter=continue-watching"),
    enabled: wantLead,
  });

  // ── favourites: the API returns them whole and searches films (cast included); sorting happens here
  const favMovies = useQuery<WallMovie[]>({
    queryKey: ["movies", "favorites", "wall", lib, q.search],
    queryFn: () => getJson(`/api/movies?filter=favorites&limit=5000${lib ? `&libraryId=${lib}` : ""}${q.search ? `&deep=1&search=${encodeURIComponent(q.search)}` : ""}`),
    enabled: q.tab === "favorites",
    placeholderData: keepPreviousData,
  });
  const favPeople = useQuery<WallPerson[]>({
    queryKey: ["people", "favorites", "wall", lib],
    queryFn: () => getJson(`/api/people?filter=favorites&limit=5000${lib ? `&libraryId=${lib}` : ""}`),
    enabled: q.tab === "favorites",
    placeholderData: keepPreviousData,
  });

  // ── everything else: sparse pages, fetched where the wall is looking
  const listKey = paged ? pageKey(q, 0)[2] : `${q.tab}|${lib}|${q.search}|${q.sort}|${q.order}`;
  const [wanted, setWanted] = useState<{ key: string; pages: number[] }>({ key: listKey, pages: [0] });
  const pages = wanted.key === listKey ? wanted.pages : [0];
  const results = useQueries({
    queries: paged
      ? pages.map((n) => ({ queryKey: pageKey(q, n), queryFn: () => getJson<Page<WallMovie | WallPerson>>(pageUrl(q, n)) }))
      : [],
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
    return { grid: new WeakMap<object, StageItem>(), continue: new WeakMap<object, StageItem>(), feature: new WeakMap<object, StageItem>() };
  }, [text, prefs]);

  const ready = boxes ? true : waiting ? false : paged ? !!first?.data && (!wantLead || !cont.isPending) : q.tab === "continue" ? !cont.isPending : !!favMovies.data && !!favPeople.data;
  const error = boxes || waiting ? false : paged ? !!first?.isError : q.tab === "continue" ? cont.isError : favMovies.isError || favPeople.isError;
  const loaded = results.map((r) => r.data);

  // useQueries returns a new array every render; key the memo on the page objects themselves
  const stamp = useStamp(loaded);
  const data = useMemo<WallData | null>(() => {
    if (!ready || error) return null;
    if (shelf) {
      const items = shelf.map((b) => boxItem(b, shelf.length));
      return { key: "shelf", lead: 0, count: items.length, second: 0, shelf: true, item: (i) => items[i] ?? null, entry: () => null, indexOf: (id) => items.findIndex((b) => b.key === id), request: () => {} };
    }
    const lead: WallEntry[] = wantLead ? (cont.data ?? []).map((movie) => ({ kind: "movie", section: "continue", movie })) : [];
    const make = (e: WallEntry): StageItem => {
      const raw = e.kind === "movie" ? e.movie : e.person;
      let it = cache[e.section].get(raw);
      if (!it) cache[e.section].set(raw, (it = toItem(e, text, prefs, true)));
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
    const byPage = new Map(pages.map((p, k) => [p, loaded[k]]));
    const wrap = (raw: WallMovie | WallPerson): WallEntry =>
      q.tab === "actors" ? { kind: "person", section: "grid", person: raw as WallPerson } : { kind: "movie", section: "grid", movie: raw as WallMovie };
    const cached = (p: number) => byPage.get(p) ?? client.getQueryData<Page<WallMovie | WallPerson>>(pageKey(q, p));
    const count = first!.data!.totalCount;
    const raw = (k: number) => cached(Math.floor(k / PAGE))?.items[k % PAGE];

    // Large stills: the first film is brought to the front, further down the best of each block goes to its head.
    const head = first!.data!.items as WallMovie[];
    const features = plainAll && count >= 4 && head.filter((m) => m.fanartPath).length >= head.length * 0.3;
    const lifted = features ? opener(head, new Set(row.map((e) => (e.kind === "movie" ? e.movie.id : "")))) : -1;
    const base = (k: number) => raw(lifted <= 0 || k > lifted ? k : k ? k - 1 : lifted);
    const picks = new Map<number, number>();
    const film = (k: number): { row: WallMovie | WallPerson | undefined; big: boolean } => {
      const at = features ? k % shape.period : -1;
      const start = k - at;
      const size = at >= 0 && at < shape.block ? featureBlock(start, count, shape) : 0;
      if (!size || at >= size) return { row: base(k), big: false };
      if (!start) return { row: base(k), big: k === 0 };
      let pick = picks.get(start);
      if (pick === undefined) {
        const list = Array.from({ length: size }, (_, i) => base(start + i) as WallMovie | undefined);
        if (list.some((m) => !m)) return { row: undefined, big: false }; // all of it, or the order would change under the reader
        pick = list.reduce((a, m, i) => (m!.fanartPath && (a < 0 || score(m!) > score(list[a]!)) ? i : a), -1);
        if (pick < 0) pick = 0;
        picks.set(start, pick);
      }
      return { row: base(start + (at === 0 ? pick : at <= pick ? at - 1 : at)), big: at === 0 };
    };
    const entry = (i: number): WallEntry | null => {
      if (i < n) return row[i];
      const f = film(i - n);
      return !f.row ? null : f.big ? { kind: "movie", section: "feature", movie: f.row as WallMovie } : wrap(f.row);
    };
    return {
      ...build({
        key: listKey, lead: n, count, second: 0, entry,
        *all() {
          yield* row.entries();
          const total = Math.ceil(count / PAGE);
          for (let p = 0; p < total; p++) {
            if (!cached(p)) continue;
            for (let k = p * PAGE; k < Math.min(count, (p + 1) * PAGE); k++) {
              const e = entry(n + k);
              if (e) yield [n + k, e];
            }
          }
        },
        request: (i) => {
          if (i < n) return;
          const k = i - n;
          const start = features ? k - (k % shape.period) : k;
          for (const p of new Set([k, ...(k - start < shape.block ? [start, Math.min(count - 1, start + shape.block)] : [])].map((x) => Math.floor(x / PAGE)))) request(p);
        },
      }),
      features,
    };
    // `stamp` stands for `loaded`
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, error, shelf, stamp, shape, plainAll, cont.data, favMovies.data, favPeople.data, cache, listKey, leadMax, wantLead]);

  const [shown, setShown] = useState<WallData | null>(null);
  if (data && data !== shown) setShown(data);

  const warm = useCallback(
    async (libraryId: string) => {
      const next = { ...q, libraryId };
      if (libraryId === EVERY) void client.prefetchQuery({ queryKey: ["movies", "continue-watching"], queryFn: () => getJson("/api/movies?filter=continue-watching") });
      const page = await client.fetchQuery({ queryKey: pageKey(next, 0), queryFn: () => getJson<Page<WallMovie>>(pageUrl(next, 0)), staleTime: 60_000 }).catch(() => null);
      return page?.items.slice(0, 26).flatMap((m) => m.posterPath ?? []) ?? [];
    },
    [q, client],
  );

  return {
    warm,
    data: data ?? shown,
    loading: !data && !shown && !error,
    refreshing: !data && !error,
    error,
    retry: () => {
      void client.invalidateQueries({ queryKey: ["movies"] });
      void client.invalidateQueries({ queryKey: ["people"] });
      void client.invalidateQueries({ queryKey: ["libraries"] });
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
