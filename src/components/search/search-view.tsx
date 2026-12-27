"use client";

import "./search.css";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { Check, ChevronDown, ChevronRight, Loader2, RefreshCw, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useUserPreferences } from "@/hooks/use-user-preferences";
import { resolveImageSrc } from "@/lib/image-utils";
import { Glass, GlassSegmented } from "@/liquid/glass";
import { LiquidPage } from "@/liquid/shell/liquid-page";
import { useCinemaLibraries } from "@/liquid/wall/filter-panel";
import { ItemMenu, type MenuRequest } from "@/liquid/wall/item-menu";
import type { WallEntry } from "@/liquid/wall/items";
import { useWallActions } from "@/liquid/wall/use-actions";
import { BookmarkSearchCard, type BookmarkSearchResult, type CustomIconData } from "./bookmark-search-card";
import { focusHit, hitsIn, isArrow, neighbour } from "./keyboard";
import { clearRecentSearches, rememberSearch, useRecentSearches } from "./recent";
import { MovieTile, PersonTile, PlainTile, type OpenMenu } from "./tiles";
import { CATEGORIES, isPaged, type Category, type GroupHit, type MovieHit, type SearchResults } from "./types";
import { useSearch } from "./use-search";

const DEBOUNCE_MS = 180;
const RAIL_PEOPLE = 7;
const RAIL_TAGS = 16;

/** Where the page was scrolled, for coming back from a result. */
let lastScroll = { key: "", top: 0 };

const readCategory = (v: string | null): Category => CATEGORIES.find((c) => c === v) ?? "all";

/** Content width in rem, so row limits match what the grid really shows. */
function useWidthRem() {
  const [width, setWidth] = useState(0);
  const ref = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      setWidth(Math.round((e.contentRect.width / rem) * 10) / 10);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

const columns = (width: number, min: number, gap: number) => Math.max(1, Math.floor((width + gap) / (min + gap)));
// Same minimums as search.css (the phone layout starts at 48rem minus gutters).
const isPhone = (width: number) => width < 46;
const posterCols = (width: number, page: number) => columns(width, isPhone(page) ? 6.4 : 8.5, isPhone(page) ? 0.7 : 0.9);
const bookmarkCols = (width: number, page: number) => columns(width, isPhone(page) ? 10 : 13.2, isPhone(page) ? 0.7 : 0.9);

/** Play in IINA / PotPlayer when the user turned that on; undefined otherwise. */
function useExternalLaunch() {
  const { data: prefs } = useUserPreferences();
  const player = prefs?.externalPlayerName;
  const known = player === "IINA" || player === "PotPlayer" ? player : null;
  if (!prefs?.externalPlayerEnabled || !known) return undefined;
  return (movieId: string, disc?: number | null, start?: number) => {
    const local = ["localhost", "127.0.0.1", "::1"].includes(window.location.hostname) && (prefs.externalPlayerMode || "local") !== "stream";
    if (local) {
      void fetch(`/api/movies/${movieId}/play-external`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ disc: disc ?? undefined, startSeconds: start }),
      });
      return;
    }
    const stream = `${window.location.origin}/api/movies/${movieId}/stream${disc && disc > 1 ? `?disc=${disc}` : ""}`;
    window.location.href =
      known === "IINA"
        ? `iina://weblink?url=${encodeURIComponent(stream)}${start ? `&start=${start}` : ""}`
        : `potplayer://${stream}${start ? ` /seek=${Math.round(start)}` : ""}`;
  };
}

export function SearchView() {
  const t = useTranslations("search");
  const params = useSearchParams();
  const [text, setText] = useState(() => params.get("q") ?? "");
  const [query, setQuery] = useState(() => text.trim());
  const [category, setCategory] = useState<Category>(() => readCategory(params.get("category")));
  const [libraryId, setLibraryId] = useState(() => params.get("libraryId") ?? "");
  const [menu, setMenu] = useState<MenuRequest | null>(null);

  const page = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const jump = useRef(false); // Enter was pressed before the results arrived
  const [widthRef, width] = useWidthRem();

  const libraries = useCinemaLibraries();
  const libraryName = libraries.find((l) => l.id === libraryId)?.name;
  const { results, counts, pending, failed, settled, more, loadingMore } = useSearch(query, category, libraryId);
  const actions = useWallActions();
  const launch = useExternalLaunch();
  const { data: customIcons } = useQuery<CustomIconData[]>({
    queryKey: ["bookmark-icons"],
    queryFn: () => fetch("/api/settings/bookmark-icons").then((r) => r.json()),
    enabled: !!query,
  });

  useEffect(() => {
    const next = text.trim();
    if (next === query) return;
    const id = setTimeout(() => setQuery(next), next ? DEBOUNCE_MS : 0);
    return () => clearTimeout(id);
  }, [text, query]);

  // The URL always describes what is shown, without adding history entries.
  const search = useMemo(() => {
    const p = new URLSearchParams();
    if (query) p.set("q", query);
    if (category !== "all") p.set("category", category);
    if (libraryId) p.set("libraryId", libraryId);
    return p.toString();
  }, [query, category, libraryId]);
  useEffect(() => {
    if (window.location.pathname === "/search") window.history.replaceState(null, "", search ? `/search?${search}` : "/search");
  }, [search]);

  // Phones scroll the bar sideways: keep the chosen category in view.
  const bar = useRef<HTMLDivElement>(null);
  const hasCounts = !!counts;
  useEffect(() => {
    const el = bar.current;
    const on = el?.querySelector<HTMLElement>("[data-on]");
    if (!el || !on || el.scrollWidth <= el.clientWidth) return;
    const a = el.getBoundingClientRect();
    const b = on.getBoundingClientRect();
    el.scrollLeft += b.left + b.width / 2 - (a.left + a.width / 2);
  }, [category, hasCounts]);

  // Back from a result: same place. A new search: top.
  const placed = useRef<string | null>(null);
  const ready = width > 0 && (!query || !!results);
  useLayoutEffect(() => {
    if (!ready || !page.current || placed.current === search) return;
    page.current.scrollTop = placed.current === null && lastScroll.key === search ? lastScroll.top : 0;
    placed.current = search;
  }, [ready, search]);

  // A phone keyboard only pops up when there is nothing to look at yet.
  useEffect(() => {
    const el = input.current;
    if (!el || (el.value && !matchMedia("(hover: hover)").matches)) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, []);

  const toFirstHit = useCallback(() => {
    // Previews of a genre arrive a moment after the counts: try again shortly,
    // unless the focus has moved on.
    const attempt = (left: number) => {
      const first = page.current && hitsIn(page.current)[0];
      if (first) focusHit(first);
      else if (left > 0) setTimeout(() => document.activeElement === input.current && attempt(left - 1), 80);
    };
    attempt(15);
  }, []);
  useEffect(() => {
    if (!jump.current || !settled || query !== text.trim()) return;
    jump.current = false;
    toFirstHit();
  }, [settled, query, text, toFirstHit]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.nativeEvent.isComposing || e.metaKey || e.ctrlKey || e.altKey) return;
    const target = e.target as HTMLElement;
    if (target === input.current) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        toFirstHit();
      } else if (e.key === "Enter") {
        e.preventDefault();
        const q = text.trim();
        rememberSearch(q);
        if (settled && q === query) toFirstHit();
        else {
          jump.current = true;
          setQuery(q);
        }
      } else if (e.key === "Escape" && text) {
        e.preventDefault();
        setText("");
      }
      return;
    }
    const hit = target.closest<HTMLElement>("[data-hit]");
    if (hit && page.current && isArrow(e.key)) {
      e.preventDefault();
      const next = neighbour(page.current, hit, e.key);
      if (next) focusHit(next);
      else if (e.key === "ArrowUp") {
        page.current.scrollTop = 0;
        input.current?.focus();
      }
    } else if (hit && (e.key === "Escape" || e.key === "/")) {
      e.preventDefault();
      input.current?.focus();
    } else if (hit && e.key.length === 1 && e.key !== " ") {
      input.current?.focus(); // keep typing: the character lands in the field
    }
  };

  const openMenu = useCallback<OpenMenu>((entry, x, y) => {
    // Search rows don't carry favourite / watched; ask before showing toggles.
    const movie = entry.kind === "movie";
    fetch(`/api/${movie ? "movies" : "people"}/${movie ? entry.movie.id : entry.person.id}/user-data`)
      .then((r) => (r.ok ? r.json() : {}))
      .catch(() => ({}))
      .then((d: { isFavorite?: boolean; isPlayed?: boolean }) => {
        const full: WallEntry =
          entry.kind === "movie"
            ? { ...entry, movie: { ...entry.movie, isFavorite: d.isFavorite, isWatched: d.isPlayed } }
            : { ...entry, person: { ...entry.person, isFavorite: d.isFavorite } };
        setMenu({ entry: full, x, y });
      });
  }, []);

  const totals: Partial<Record<Category, number>> = counts
    ? {
        movies: counts.movies.totalCount,
        people: counts.people.totalCount,
        bookmarks: counts.bookmarks.totalCount,
        genres: counts.genres.totalCount,
        tags: counts.tags.totalCount,
      }
    : {};
  const names: Record<Category, string> = {
    all: t("categoryAll"),
    movies: t("categoryMovies"),
    people: t("categoryPeople"),
    bookmarks: t("categoryBookmarks"),
    genres: t("categoryGenres"),
    tags: t("categoryTags"),
  };
  const open = (c: Category) => {
    setCategory(c);
    if (page.current) page.current.scrollTop = 0;
  };

  return (
    <div className="h-full" onKeyDown={onKeyDown}>
      <div className="sr-head">
        <Glass as="label" shape="pill" className="sr-field">
          {pending && text ? <Loader2 aria-hidden className="animate-spin" /> : <Search aria-hidden />}
          <input
            ref={input}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={t("searchPlaceholder")}
            aria-label={t("search")}
            spellCheck={false}
            autoComplete="off"
            autoCapitalize="off"
            enterKeyHint="search"
          />
          {text && (
            <button
              type="button"
              aria-label={t("clear")}
              className="focus-ring"
              onClick={() => {
                setText("");
                input.current?.focus();
              }}
            >
              <X />
            </button>
          )}
        </Glass>
        {query && (
          <div ref={bar} className="sr-bar">
            <GlassSegmented<Category>
              size="sm"
              label={t("sections")}
              value={category}
              onChange={open}
              items={CATEGORIES.map((c) => ({
                value: c,
                label: (
                  <>
                    {names[c]}
                    {!!totals[c] && <span className="sr-count">{totals[c]}</span>}
                  </>
                ),
              }))}
            />
            {libraries.length > 1 && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Glass as="button" type="button" interactive className="sr-lib focus-ring">
                    {libraryName ?? t("allLibraries")}
                    <ChevronDown />
                  </Glass>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  {[{ id: "", name: t("allLibraries") }, ...libraries].map((l) => (
                    <DropdownMenuItem key={l.id} onClick={() => setLibraryId(l.id)} className="justify-between gap-6">
                      {l.name}
                      {l.id === libraryId && <Check />}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
        )}
      </div>

      <LiquidPage
        ref={page}
        id="search-scroll-container"
        width="full"
        className={query ? "sr-page" : "sr-page sr-page-idle"}
      >
        <div
          ref={widthRef}
          onClickCapture={(e) => {
            if (!(e.target as HTMLElement).closest("a")) return;
            rememberSearch(query);
            lastScroll = { key: search, top: page.current?.scrollTop ?? 0 };
          }}
        >
          {!query && width > 0 && <Idle width={width} onPick={setText} onMenu={openMenu} />}
          {query && results && width > 0 && (
            <Results
              results={results}
              query={query}
              category={category}
              libraryId={libraryId}
              names={names}
              width={width}
              customIcons={customIcons}
              launch={launch}
              onMenu={openMenu}
              onCategory={open}
              more={more}
              loadingMore={loadingMore}
              dim={!settled}
            />
          )}
          {query && failed && !results && <p className="sr-none">{t("failed")}</p>}
        </div>
      </LiquidPage>

      <ItemMenu request={menu} onClose={() => setMenu(null)} actions={actions} />
      {actions.errorToast}
    </div>
  );
}

// ── Nothing typed yet ────────────────────────────────────

function Idle({ width, onPick, onMenu }: { width: number; onPick: (q: string) => void; onMenu: OpenMenu }) {
  const t = useTranslations("search");
  const recent = useRecentSearches();
  // Shuffled once per fetch, so the picks stay put while the page is open.
  const { data: picks, refetch, isFetching } = useQuery<MovieHit[]>({
    queryKey: ["search", "picks"],
    queryFn: async () => {
      const list: MovieHit[] = await fetch("/api/movies?limit=100").then((r) => r.json());
      return list
        .map((m) => [Math.random(), m] as const)
        .sort((a, b) => a[0] - b[0])
        .map(([, m]) => m);
    },
    staleTime: Infinity,
  });
  const cols = posterCols(width, width);
  return (
    <div className="sr-stack">
      {recent.length > 0 && (
        <Section
          title={t("recent")}
          action={
            <Button variant="ghost" size="sm" onClick={clearRecentSearches}>
              {t("clearRecent")}
            </Button>
          }
        >
          <div className="sr-chips">
            {recent.map((q) => (
              <button key={q} type="button" data-hit className="sr-chip focus-ring" onClick={() => onPick(q)}>
                {q}
              </button>
            ))}
          </div>
        </Section>
      )}
      {!!picks?.length && (
        <Section
          title={t("suggestions")}
          action={
            <Button variant="ghost" size="sm" disabled={isFetching} onClick={() => void refetch()}>
              <RefreshCw />
              {t("shuffle")}
            </Button>
          }
        >
          <div className="sr-grid">
            {picks.slice(0, Math.max(cols * (isPhone(width) ? 5 : 3), 12)).map((m) => (
              <MovieTile key={m.id} movie={m} onMenu={onMenu} />
            ))}
          </div>
        </Section>
      )}
    </div>
  );
}

// ── Results ──────────────────────────────────────────────

function Section({ title, count, onAll, action, children, id }: { title: string; count?: number; onAll?: () => void; action?: ReactNode; children: ReactNode; id?: string }) {
  const t = useTranslations("search");
  return (
    <section id={id}>
      <div className="sr-title">
        <h2>
          {title}
          {count != null && count > 0 && <span className="sr-count">{count}</span>}
        </h2>
        {onAll && (
          <button type="button" className="sr-all focus-ring" onClick={onAll}>
            {t("seeAll")}
            <ChevronRight />
          </button>
        )}
        {action}
      </div>
      {children}
    </section>
  );
}

interface ResultsProps {
  results: SearchResults;
  query: string;
  category: Category;
  libraryId: string;
  names: Record<Category, string>;
  width: number;
  customIcons?: CustomIconData[];
  launch?: (movieId: string, disc?: number | null, start?: number) => void;
  onMenu: OpenMenu;
  onCategory: (c: Category) => void;
  more?: () => void;
  loadingMore: boolean;
  /** Still showing the previous query. */
  dim: boolean;
}

function Results(p: ResultsProps) {
  const t = useTranslations("search");
  const { results: r, category, names } = p;
  const has = {
    movies: r.movies.items.length > 0,
    people: r.people.items.length > 0,
    bookmarks: r.bookmarks.items.length > 0,
    genres: r.genres.items.length > 0,
    tags: r.tags.items.length > 0,
    tv: r.tvShows.length + r.tvEpisodes.length + r.tvPeople.length + r.tvBookmarks.length > 0,
  };
  const none = category === "all" ? !Object.values(has).some(Boolean) : !has[category];
  if (none)
    return (
      <div className="sr-none" role="status">
        <p>{category === "all" ? t("noResults", { query: p.query }) : t("noResultsForCategory", { category: names[category], query: p.query })}</p>
        {category !== "all" && (
          <Button variant="outline" size="sm" onClick={() => p.onCategory("all")}>
            {t("searchAll")}
          </Button>
        )}
        {category === "all" && p.libraryId && <p className="sr-dim">{t("tryAllLibraries")}</p>}
      </div>
    );
  return (
    <div className="sr-stack" data-dim={p.dim || undefined}>
      {category === "all" ? <AllResults {...p} has={has} /> : <OneCategory {...p} />}
      {isPaged(category) && (p.more || p.loadingMore) && (
        <Button variant="outline" className="self-center" disabled={p.loadingMore} onClick={p.more}>
          {p.loadingMore && <Loader2 className="animate-spin" />}
          {p.loadingMore ? t("loading") : t("loadMore")}
        </Button>
      )}
    </div>
  );
}

const wallHref = (kind: "genre" | "tag", name: string, libraryId: string) =>
  `/movies?${new URLSearchParams({ ...(libraryId && { libraryId }), [kind]: name })}`;

function Chips({ kind, items, libraryId }: { kind: "genre" | "tag"; items: GroupHit[]; libraryId: string }) {
  return (
    <div className="sr-chips">
      {items.map((g) => (
        <Link key={g.name} href={wallHref(kind, g.name, libraryId)} data-hit className="sr-chip focus-ring">
          {g.name}
          <span className="sr-count">{g.movieCount}</span>
        </Link>
      ))}
    </div>
  );
}

/** Genres or tags with their best films. */
function Groups({ kind, kindName, items, libraryId, width, onMenu }: { kind: "genre" | "tag"; kindName?: string; items: GroupHit[]; libraryId: string; width: number; onMenu: OpenMenu }) {
  const t = useTranslations("search");
  const two = width >= 68 && items.length > 1;
  const cols = Math.min(6, columns(two ? (width - 2.5) / 2 : width, isPhone(width) ? 6.4 : 7.4, 0.9));
  return (
    <div className={two ? "sr-groups sr-groups-2" : "sr-groups"}>
      {items.map((g) => (
        <section key={g.name}>
          <h3 className="sr-title">
            <Link href={wallHref(kind, g.name, libraryId)} data-hit className="sr-group-name focus-ring">
              {g.name}
              <span className="sr-count">
                {kindName && `${kindName} · `}
                {t("moviesInGenre", { count: g.movieCount })}
              </span>
              <ChevronRight />
            </Link>
          </h3>
          <div className="sr-grid" style={{ gridTemplateColumns: `repeat(${Math.max(cols, 3)}, minmax(0, 11rem))` }}>
            {g.previewMovies.slice(0, Math.max(cols, 3)).map((m) => (
              <MovieTile key={m.id} movie={m} onMenu={onMenu} />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

function BookmarkCards({ items, customIcons, launch, showFilm = true }: { items: BookmarkSearchResult[]; showFilm?: boolean } & Pick<ResultsProps, "customIcons" | "launch">) {
  const t = useTranslations("search");
  return (
    <div className="sr-bms">
      {items.map((b) => (
        <BookmarkSearchCard
          key={b.id}
          href={`/movies/${b.movieId}/play?t=${b.timestampSeconds}${b.discNumber && b.discNumber > 1 ? `&disc=${b.discNumber}` : ""}`}
          onLaunch={launch && (() => launch(b.movieId, b.discNumber, b.timestampSeconds))}
          seconds={b.timestampSeconds}
          iconType={b.iconType}
          customIcons={customIcons}
          thumbnailPath={b.thumbnailPath}
          aspect={b.thumbnailAspect}
          posterPath={b.moviePosterPath}
          title={showFilm ? b.movieTitle : undefined}
          extra={b.discNumber && b.discNumber > 1 ? t("disc", { number: b.discNumber }) : undefined}
          note={b.note}
          tags={b.tags}
        />
      ))}
    </div>
  );
}

function AllResults(p: ResultsProps & { has: Record<"movies" | "people" | "bookmarks" | "genres" | "tags" | "tv", boolean> }) {
  const t = useTranslations("search");
  const { results: r, has, names, width, libraryId, onMenu, onCategory } = p;

  // Only a genre or tag matched ("comedy"): show the films behind it.
  const bare = !has.movies && !has.people && !has.bookmarks;
  const wide = width >= 68;
  const railPeople = has.movies || has.bookmarks;
  const rail = wide && !bare && ((has.people && railPeople) || has.genres || has.tags);
  const railWidth = Math.min(23, Math.max(18.5, width * 0.2));
  const main = rail ? width - railWidth - 2.6 : width;
  const cols = posterCols(main, width);
  const bmCols = bookmarkCols(main, width);
  const movieRows = isPhone(width) ? 3 : 2;
  const movies = r.movies.items.slice(0, cols * movieRows);
  const bookmarks = r.bookmarks.items.slice(0, bmCols * (isPhone(width) ? 3 : 2));
  const people = r.people.items.slice(0, rail && railPeople ? RAIL_PEOPLE : cols * (has.movies ? 1 : 2));
  const tags = rail ? r.tags.items.slice(0, RAIL_TAGS) : r.tags.items.slice(0, isPhone(width) ? 12 : 40);
  const all = (c: Category, shown: number, total: number) => (total > shown ? () => onCategory(c) : undefined);

  const peopleSection = has.people && (
    <Section title={names.people} count={r.people.totalCount} onAll={all("people", people.length, r.people.totalCount)}>
      <div className={rail && railPeople ? "sr-person-list" : "sr-grid"}>
        {people.map((person) => (
          <PersonTile key={person.id} person={person} row={rail && railPeople} onMenu={onMenu} />
        ))}
      </div>
    </Section>
  );
  const groupSections = !bare && (
    <>
      {has.genres && (
        <Section title={names.genres} count={r.genres.totalCount} onAll={() => onCategory("genres")}>
          <Chips kind="genre" items={r.genres.items} libraryId={libraryId} />
        </Section>
      )}
      {has.tags && (
        <Section title={names.tags} count={r.tags.totalCount} onAll={() => onCategory("tags")}>
          <Chips kind="tag" items={tags} libraryId={libraryId} />
        </Section>
      )}
    </>
  );

  return (
    <div className={rail ? "sr-split" : "sr-stack"} style={rail ? { gridTemplateColumns: `minmax(0, 1fr) ${railWidth}rem` } : undefined}>
      <div className="sr-stack">
        {has.movies && (
          <Section title={names.movies} count={r.movies.totalCount} onAll={all("movies", movies.length, r.movies.totalCount)}>
            <div className="sr-grid" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 11rem))` }}>
              {movies.map((m) => (
                <MovieTile key={m.id} movie={m} onMenu={onMenu} />
              ))}
            </div>
          </Section>
        )}
        {!(rail && railPeople) && peopleSection}
        {has.bookmarks && (
          <Section title={names.bookmarks} count={r.bookmarks.totalCount} onAll={all("bookmarks", bookmarks.length, r.bookmarks.totalCount)}>
            <BookmarkCards items={bookmarks} customIcons={p.customIcons} launch={p.launch} />
          </Section>
        )}
        {bare && (has.genres || has.tags) && <BareGroups {...p} />}
        {!rail && groupSections}
        <TvSections results={r} cols={cols} />
      </div>
      {rail && (
        <aside className="sr-stack" aria-label={t("sections")}>
          {railPeople && peopleSection}
          {groupSections}
        </aside>
      )}
    </div>
  );
}

function BareGroups({ query, libraryId, names, width, onMenu, results }: ResultsProps) {
  // The combined search leaves the preview films out; ask for them here.
  const load = (category: Category) => () =>
    fetch(`/api/search?${new URLSearchParams({ q: query, category, ...(libraryId && { libraryId }) })}`).then((r) => r.json() as Promise<SearchResults>);
  const genres = useQuery({ queryKey: ["search", query, "genres-preview", libraryId], queryFn: load("genres"), enabled: results.genres.items.length > 0 });
  const tags = useQuery({ queryKey: ["search", query, "tags-preview", libraryId], queryFn: load("tags"), enabled: results.tags.items.length > 0 });
  const g = genres.data?.genres;
  const k = tags.data?.tags;
  return (
    <>
      {!!g?.items.length && <Groups kind="genre" kindName={names.genres} items={g.items.slice(0, 4)} libraryId={libraryId} width={width} onMenu={onMenu} />}
      {!!k?.items.length && <Groups kind="tag" kindName={names.tags} items={k.items.slice(0, 6)} libraryId={libraryId} width={width} onMenu={onMenu} />}
    </>
  );
}

function OneCategory({ results: r, category, libraryId, names, width, customIcons, launch, onMenu }: ResultsProps) {
  const t = useTranslations("search");
  const films = useMemo(() => {
    const map = new Map<string, BookmarkSearchResult[]>();
    for (const b of r.bookmarks.items) map.set(b.movieId, [...(map.get(b.movieId) ?? []), b]);
    return [...map.values()];
  }, [r.bookmarks.items]);

  if (category === "movies")
    return (
      <div className="sr-grid" aria-label={names.movies}>
        {r.movies.items.map((m) => (
          <MovieTile key={m.id} movie={m} onMenu={onMenu} />
        ))}
      </div>
    );
  if (category === "people")
    return (
      <div className="sr-grid" aria-label={names.people}>
        {r.people.items.map((person) => (
          <PersonTile key={person.id} person={person} onMenu={onMenu} />
        ))}
      </div>
    );
  if (category === "bookmarks")
    return (
      <>
        {films.map((list) => (
          <section key={list[0].movieId}>
            <h2 className="sr-title">
              <Link href={`/movies/${list[0].movieId}`} data-hit className="sr-group-name focus-ring">
                {list[0].movieTitle}
                <span className="sr-count">
                  {list[0].movieYear ? `${list[0].movieYear} · ` : ""}
                  {t("bookmarkCount", { count: list.length })}
                </span>
                <ChevronRight />
              </Link>
            </h2>
            <BookmarkCards items={list} customIcons={customIcons} launch={launch} showFilm={false} />
          </section>
        ))}
      </>
    );
  // `all` has no preview films; wait for the full answer instead of showing gaps.
  const groups = category === "genres" ? r.genres.items : r.tags.items;
  if (!groups.some((g) => g.previewMovies.length)) return <Chips kind={category === "genres" ? "genre" : "tag"} items={groups} libraryId={libraryId} />;
  return <Groups kind={category === "genres" ? "genre" : "tag"} items={groups} libraryId={libraryId} width={width} onMenu={onMenu} />;
}

/** TV has its own tables and pages: separate groups that only link into /tv. */
function TvSections({ results: r, cols }: { results: SearchResults; cols: number }) {
  const t = useTranslations("search");
  return (
    <>
      {r.tvShows.length > 0 && (
        <Section title={t("tvShows")} count={r.tvShows.length}>
          <div className="sr-grid">
            {r.tvShows.slice(0, cols * 2).map((s) => (
              <PlainTile key={s.id} href={`/tv/${s.id}`} title={s.title} sub={s.year ? String(s.year) : undefined} path={s.posterPath} blur={s.posterBlur} />
            ))}
          </div>
        </Section>
      )}
      {r.tvEpisodes.length > 0 && (
        <Section title={t("episodes")} count={r.tvEpisodes.length}>
          <div className="sr-bms">
            {r.tvEpisodes.map((e) => (
              <Link key={e.id} href={`/tv/episodes/${e.id}/play`} data-hit className="sr-bm focus-ring" title={`${e.showTitle} S${e.seasonNumber}E${e.episodeNumber}`}>
                <span className="sr-bm-pic">
                  {e.stillPath ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={resolveImageSrc(e.stillPath, 480)} alt="" loading="lazy" decoding="async" draggable={false} />
                  ) : (
                    <span className="sr-noimg">{e.showTitle}</span>
                  )}
                </span>
                <span className="sr-bm-text">
                  <span className="sr-bm-title">{e.title ?? `S${e.seasonNumber}E${e.episodeNumber}`}</span>
                  <span className="sr-bm-note">
                    {e.showTitle} · S{e.seasonNumber}E{e.episodeNumber}
                  </span>
                </span>
              </Link>
            ))}
          </div>
        </Section>
      )}
      {r.tvPeople.length > 0 && (
        <Section title={t("tvCast")} count={r.tvPeople.length}>
          <div className="sr-grid">
            {r.tvPeople.slice(0, cols * 2).map((q) => (
              <PlainTile key={q.id} href={`/tv/people/${q.id}`} title={q.name} path={q.photoPath} blur={q.photoBlur} />
            ))}
          </div>
        </Section>
      )}
      {r.tvBookmarks.length > 0 && (
        <Section title={t("tvBookmarks")} count={r.tvBookmarks.length}>
          <div className="sr-bms">
            {r.tvBookmarks.map((b) => (
              <BookmarkSearchCard
                key={b.id}
                href={`/tv/episodes/${b.episodeId}/play?t=${b.timestampSeconds}`}
                seconds={b.timestampSeconds}
                iconType={b.iconType}
                thumbnailPath={b.thumbnailPath}
                aspect={b.thumbnailAspect}
                posterPath={b.showPosterPath}
                title={b.showTitle}
                extra={`S${b.seasonNumber}E${b.episodeNumber}`}
                note={b.note}
                tags={b.tags}
              />
            ))}
          </div>
        </Section>
      )}
    </>
  );
}
