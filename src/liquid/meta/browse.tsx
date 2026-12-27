"use client";

import { memo, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useSearchParams } from "next/navigation";
import { keepPreviousData, useInfiniteQuery, useQueries, useQueryClient, type InfiniteData } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { RefreshCw, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MovieMetadataEditor } from "@/components/movie/movie-metadata-editor";
import { PersonMetadataEditor } from "@/components/people/person-metadata-editor";
import { useInfiniteScroll } from "@/hooks/use-infinite-scroll";
import { Glass, GlassSegmented } from "@/liquid/glass";
import { LiquidPage } from "@/liquid/shell/liquid-page";
import { resolveImageSrc } from "@/lib/image-utils";
import { getRecord } from "./prefetch";
import "./meta.css";

type Kind = "movies" | "people";
type Gap = "overview" | "date" | "fanart" | "height" | "cupSize";
type Filter = "all" | "any" | Gap;

const GAPS: Record<Kind, Gap[]> = {
  movies: ["overview", "date", "fanart"],
  people: ["overview", "date", "fanart", "height", "cupSize"],
};
const PAGE = 80;

interface Item {
  id: string;
  title: string;
  year?: number | null;
  picture?: string | null;
  blur?: string | null;
  missing: Gap[];
}

interface Raw {
  id: string;
  title?: string;
  name?: string;
  year?: number | null;
  posterPath?: string | null;
  posterBlur?: string | null;
  photoPath?: string | null;
  photoBlur?: string | null;
  missingFields: Gap[];
}

interface Page {
  items: Item[];
  total: number;
}

const listUrl = (kind: Kind, filter: Filter, search: string, page: number, limit: number) => {
  const p = new URLSearchParams({ type: kind, page: String(page), limit: String(limit) });
  if (filter !== "all") p.set("missing", filter);
  if (search) p.set("search", search);
  return `/api/metadata/incomplete?${p}`;
};

async function getPage(url: string): Promise<Page> {
  const r = await getRecord<{ items: Raw[]; total: number }>(url);
  return {
    total: r.total,
    items: r.items.map((x) => ({
      id: x.id,
      title: x.title ?? x.name ?? "",
      year: x.year,
      picture: x.posterPath ?? x.photoPath,
      blur: x.posterBlur ?? x.photoBlur,
      missing: x.missingFields,
    })),
  };
}

export function MetadataBrowser() {
  const t = useTranslations("metaEdit");
  const td = useTranslations("dashboard");
  const client = useQueryClient();
  const params = useSearchParams();
  const [kind, setKind] = useState<Kind>(params.get("type") === "people" ? "people" : "movies");
  const [filter, setFilter] = useState<Filter>(() => {
    const f = params.get("missing") as Filter | null;
    return f && (f === "any" || GAPS[params.get("type") === "people" ? "people" : "movies"].includes(f as Gap)) ? f : "all";
  });
  const [text, setText] = useState(params.get("q") ?? "");
  const [search, setSearch] = useState(text);
  const [editing, setEditing] = useState<string | null>(null);
  const grid = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const h = setTimeout(() => setSearch(text.trim()), 180);
    return () => clearTimeout(h);
  }, [text]);
  // The view survives reloads and the back button.
  useEffect(() => {
    const p = new URLSearchParams();
    if (kind === "people") p.set("type", kind);
    if (filter !== "all") p.set("missing", filter);
    if (search) p.set("q", search);
    const url = `/metadata/browse${p.size ? `?${p}` : ""}`;
    if (url !== location.pathname + location.search) history.replaceState(null, "", url);
  }, [kind, filter, search]);

  const key = ["metadata-browse", kind, filter, search];
  const list = useInfiniteQuery({
    queryKey: key,
    queryFn: ({ pageParam }) => getPage(listUrl(kind, filter, search, pageParam, PAGE)),
    initialPageParam: 1,
    getNextPageParam: (last, all) => (all.length * PAGE < last.total ? all.length + 1 : undefined),
    // Same kind: keep the old posters up while the filter loads.
    placeholderData: (old, q) => (q?.queryKey[1] === kind ? keepPreviousData(old) : undefined),
    refetchOnWindowFocus: false,
  });
  const items = useMemo(() => {
    // Offset paging can repeat a row when something was renamed meanwhile.
    const seen = new Set<string>();
    return (list.data?.pages ?? []).flatMap((p) => p.items).filter((i) => !seen.has(i.id) && seen.add(i.id));
  }, [list.data]);
  const total = list.data?.pages[0]?.total ?? 0;

  const filters: Filter[] = ["all", "any", ...GAPS[kind]];
  const counts = useQueries({
    queries: filters.map((f) => ({ queryKey: ["metadata-count", kind, f], queryFn: async () => (await getRecord<{ total: number }>(listUrl(kind, f, "", 1, 1))).total })),
    combine: (r) => r.map((q) => q.data),
  });

  const { hasNextPage, isFetchingNextPage, fetchNextPage } = list;
  const { sentinelRef } = useInfiniteScroll({ hasNextPage, isFetchingNextPage, fetchNextPage, rootMargin: "1200px" });

  const at = editing ? items.findIndex((i) => i.id === editing) : -1;
  useEffect(() => {
    if (at >= 0 && at > items.length - 6 && hasNextPage && !isFetchingNextPage) void fetchNextPage();
  }, [at, items.length, hasNextPage, isFetchingNextPage, fetchNextPage]);

  const nav = at >= 0 ? { index: at, total, prevId: items[at - 1]?.id, nextId: items[at + 1]?.id, go: setEditing } : undefined;
  const refresh = () => {
    void client.invalidateQueries({ queryKey: ["metadata-browse"] });
    void client.invalidateQueries({ queryKey: ["metadata-count"] });
  };
  const card = (id: string) => grid.current?.querySelector<HTMLElement>(`[data-id="${id}"]`);
  const close = () => {
    const el = editing && card(editing);
    setEditing(null);
    if (el) {
      el.scrollIntoView({ block: "nearest" });
      requestAnimationFrame(() => el.focus({ preventScroll: true }));
    }
    refresh();
  };
  /** Saved rows stay in place while stepping; the list is re-read on close. */
  const patch = (id: string, change: Partial<Item>) => {
    client.setQueryData<InfiniteData<Page>>(key, (old) => old && { ...old, pages: old.pages.map((p) => ({ ...p, items: p.items.map((i) => (i.id === id ? { ...i, ...change } : i)) })) });
    void client.invalidateQueries({ queryKey: ["metadata-count"] });
  };

  const arrows = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -2, ArrowDown: 2 }[e.key];
    if (!step || e.altKey || e.ctrlKey || e.metaKey) return;
    const cards = [...e.currentTarget.children] as HTMLElement[];
    const i = cards.indexOf(document.activeElement as HTMLElement);
    if (i < 0) return;
    const cols = getComputedStyle(e.currentTarget).gridTemplateColumns.split(" ").length;
    const next = cards[i + (Math.abs(step) === 2 ? Math.sign(step) * cols : step)];
    e.preventDefault();
    next?.focus();
  };

  const loading = list.isPending;
  const label = (f: Filter) => (f === "all" ? td("browseAll") : f === "any" ? td("incomplete") : t(`gap.${f}`));

  return (
    <>
      <LiquidPage
        width="full"
        title={td("metadataBrowse")}
        className="mt-browse"
        actions={
          <Button variant="ghost" size="icon" onClick={refresh} title={t("refresh")} aria-label={t("refresh")}>
            <RefreshCw className={list.isRefetching && !isFetchingNextPage ? "animate-spin" : ""} />
          </Button>
        }
        toolbar={
          <>
            <GlassSegmented<Kind>
              label={t("kindSwitch")}
              value={kind}
              onChange={(k) => {
                setKind(k);
                if (filter !== "all" && filter !== "any" && !GAPS[k].includes(filter)) setFilter("all");
              }}
              items={[
                { value: "movies", label: td("tabMovies") },
                { value: "people", label: td("tabActors") },
              ]}
            />
            <GlassSegmented<Filter>
              label={t("gapsLabel")}
              className="mt-gaps"
              value={filter}
              onChange={setFilter}
              items={filters.map((f, i) => ({
                value: f,
                label: (
                  <>
                    {label(f)}
                    <span className="mt-tab-count" data-zero={counts[i] === 0 || undefined}>
                      {counts[i] ?? ""}
                    </span>
                  </>
                ),
              }))}
            />
            <Glass as="label" className="mt-search">
              <Search />
              <input value={text} onChange={(e) => setText(e.target.value)} placeholder={kind === "movies" ? t("findMovie") : t("findPerson")} aria-label={kind === "movies" ? t("findMovie") : t("findPerson")} />
              {text && (
                <button type="button" onClick={() => setText("")} aria-label={t("clear")}>
                  <X />
                </button>
              )}
            </Glass>
          </>
        }
      >
        {list.isError ? (
          <div className="mt-failed">
            {t("loadFailed")}
            <Button variant="outline" onClick={() => void list.refetch()}>
              {t("retry")}
            </Button>
          </div>
        ) : !loading && items.length === 0 ? (
          <p className="mt-empty">{search ? t("nothingFound", { text: search }) : filter === "all" ? td("noItems") : t("nothingMissing")}</p>
        ) : (
          <div ref={grid} className="mt-wall" data-stale={list.isPlaceholderData || undefined} onKeyDown={arrows}>
            {loading ? Array.from({ length: 40 }, (_, i) => <span key={i} className="mt-card" data-ghost />) : items.map((i) => <Card key={i.id} item={i} focus={filter} onOpen={setEditing} />)}
          </div>
        )}
        <div ref={sentinelRef} className="h-px" />
      </LiquidPage>

      {editing && kind === "movies" && (
        <MovieMetadataEditor movieId={editing} open onOpenChange={(o) => !o && close()} nav={nav} onSaved={(m) => patch(m.id, { title: m.title, year: m.year, missing: m.missing as Gap[] })} />
      )}
      {editing && kind === "people" && (
        <PersonMetadataEditor personId={editing} open onOpenChange={(o) => !o && close()} nav={nav} onSaved={(p) => patch(p.id, { title: p.name, missing: p.missing as Gap[] })} />
      )}
    </>
  );
}

const Card = memo(function Card({ item, focus, onOpen }: { item: Item; focus: Filter; onOpen: (id: string) => void }) {
  const t = useTranslations("metaEdit");
  const [bad, setBad] = useState<string | null>(null);
  const names = item.missing.map((g) => t(`gapShort.${g}`));
  const all = names.join(t("comma"));
  const line = names.length ? t("lacks", { list: all }) : null;
  return (
    <button type="button" data-id={item.id} data-lacks={line ? "" : undefined} data-focus={focus !== "all" || undefined} className="mt-card" title={names.length ? `${item.title}\n${t("lacks", { list: all })}` : item.title} onClick={() => onOpen(item.id)}>
      <span className="mt-card-art" style={item.blur ? { backgroundImage: `url(${item.blur})` } : undefined}>
        {item.picture && bad !== item.picture ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={resolveImageSrc(item.picture, 300)} alt="" loading="lazy" decoding="async" onError={() => setBad(item.picture ?? null)} />
        ) : (
          <span>{t("noPicture")}</span>
        )}
      </span>
      <span className="mt-card-name">{item.title}</span>
      <span className="mt-card-line">{line ? <em>{line}</em> : item.year}</span>
    </button>
  );
});
