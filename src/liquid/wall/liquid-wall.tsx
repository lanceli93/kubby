"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { useIsAdmin } from "@/hooks/use-is-admin";
import { DOMAINS, KINDS } from "../domains";
import { arrivedByHistory, getStage, isWallPath, markOpenedFromWall, sceneHref, useStageSnapshot } from "../stage/liquid-stage";
import { modalOpen } from "../stage/engine";
import type { StageItem, WallSource } from "../stage/types";
import { CINEMA, useWallDomain, useWallWords, WallDomainProvider, type WallDomain } from "./domain";
import { COMPACT, WALL_SEARCH_ID, WallControls, type OpenPanel } from "./controls";
import { useWallLibraries } from "./filter-panel";
import { isTitle, type WallEntry } from "./items";
import { ItemMenu, type MenuRequest } from "./item-menu";
import { leadCapacity, makeLayout, shelfPlan, type WallGeometry } from "./layout";
import { LibrarySwitch } from "./library-switch";
import { clearFilters, EVERY, filterCount, readQuery, wantsShelf, writeQuery, type WallQuery } from "./query";
import { SlabActions } from "./slab-actions";
import { useWallActions } from "./use-actions";
import { useShelf } from "./use-shelf";
import { useWallData, type WallData } from "./use-wall-data";

// Only browsers without WebGL2 ever need the classic cards.
const DomWall = dynamic(() => import("./dom-wall").then((m) => m.DomWall), { ssr: false });
const DomShelf = dynamic(() => import("./dom-wall").then((m) => m.DomShelf), { ssr: false });

// The poster wall of a domain: its home page and its list, titles and people. The pictures are
// drawn by the stage; this owns the data, the scroll container, the (invisible)
// links and everything that is real DOM on top.

interface Viewport {
  w: number;
  h: number;
  rem: number;
  safe: number;
  /** Room for the music player at the bottom, px. */
  foot: number;
}
let viewport: Viewport = { w: 0, h: 0, rem: 16, safe: 0, foot: 0 };
const SERVER_VIEW: Viewport = { w: 1920, h: 940, rem: 16, safe: 0, foot: 0 };
/** env(safe-area-inset-top) in px; CSS only hands it out through layout. */
const safeTop = () => {
  const p = document.createElement("div");
  p.style.cssText = "position:fixed;visibility:hidden;padding-top:env(safe-area-inset-top)";
  document.body.append(p);
  const v = p.offsetHeight;
  p.remove();
  return v;
};
const readViewport = () => {
  const css = getComputedStyle(document.documentElement);
  const rem = parseFloat(css.fontSize) || 16;
  const foot = (parseFloat(css.getPropertyValue("--np-space")) || 0) * rem;
  if (viewport.w !== innerWidth || viewport.h !== innerHeight || viewport.rem !== rem || viewport.foot !== foot) viewport = { w: innerWidth, h: innerHeight, rem, safe: safeTop(), foot };
  return viewport;
};
const onResize = (cb: () => void) => {
  let id = 0;
  const f = () => {
    clearTimeout(id);
    id = window.setTimeout(cb, 60);
  };
  window.addEventListener("resize", f);
  const music = new MutationObserver(cb); // the player comes and goes
  music.observe(document.documentElement, { attributeFilter: ["data-np"] });
  return () => {
    clearTimeout(id);
    music.disconnect();
    window.removeEventListener("resize", f);
  };
};

const never = () => () => {};
const scrollKey = (key: string) => `kubby-wall:${location.pathname}:${key}`;

export function LiquidWall({ domain = CINEMA }: { domain?: WallDomain }) {
  return (
    <WallDomainProvider value={domain}>
      <Wall />
    </WallDomainProvider>
  );
}

function Wall() {
  const domain = useWallDomain();
  const { home } = DOMAINS[domain.id];
  const people = KINDS[domain.person];
  const params = useSearchParams();
  const router = useRouter();
  const t = useWallWords();
  const stage = useStageSnapshot();
  const view = useSyncExternalStore(onResize, readViewport, () => SERVER_VIEW);
  const query = useMemo(() => readQuery(new URLSearchParams(params.toString())), [params]);
  const leadMax = leadCapacity(view.w, view.h, view.rem);
  const hydrated = useSyncExternalStore(never, () => true, () => false); // the libraries may be here before the page is taken over
  const libraries = useShelf();
  const many = hydrated && !!libraries?.length; // more than one library: there is something to choose
  const wants = wantsShelf(query);
  const boxes = useMemo(
    () => wants && many && libraries
      ? { boxes: libraries, plan: (watching: number, recent: number) => shelfPlan({ width: view.w, height: view.h, rem: view.rem, safe: view.safe, boxes: libraries.length, watching, recent }) }
      : null,
    [wants, many, libraries, view],
  );
  const { data, loading, error, retry, warm } = useWallData(query, leadMax, boxes, wants && !libraries);
  const shelf = data?.shelf;
  const scoped = many && !wants && !query.personId && query.tab !== "continue";
  const bar = scoped && view.w / view.rem < COMPACT;
  const actions = useWallActions();
  const [switching, setSwitching] = useState(false);
  const [panel, setPanel] = useState<OpenPanel>(params.get("tab") === "genres" ? "filter" : null);
  const [menu, setMenu] = useState<MenuRequest | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const slab = useRef<HTMLDivElement>(null);
  const fallback = stage.status === "unsupported";
  const hidden = stage.view === "scene";

  const setQuery = useCallback(
    (patch: Partial<WallQuery>, push = false) => {
      const next = { ...readQuery(new URLSearchParams(location.search)), ...patch };
      const qs = writeQuery(next);
      const mark = { [FROM_SHELF]: !!window.history.state?.[FROM_SHELF] };
      window.history[push ? "pushState" : "replaceState"](push ? { [FROM_SHELF]: true } : mark, "", qs ? `${location.pathname}?${qs}` : location.pathname); // Next follows
    },
    [],
  );
  /** Back to the libraries: the step that led here is undone, or taken forward when there was none. */
  const toShelf = useCallback(() => {
    if (window.history.state?.[FROM_SHELF]) window.history.back();
    else setQuery({ ...clearFilters(readQuery(new URLSearchParams(location.search))), tab: "all", libraryId: "", search: "" });
  }, [setQuery]);

  // ── heading: whose films, or what the two favourite sections are
  const { data: person } = useQuery<{ name: string }>({
    queryKey: [people.one, query.personId],
    queryFn: () => fetch(`${people.api}/${query.personId}`).then((r) => r.json()),
    enabled: !!query.personId,
  });
  const favorites = query.tab === "favorites";
  const both = favorites && !!data?.second && !!data.count;
  const personName = query.personId ? person?.name : undefined;

  const layout = useMemo<WallGeometry | null>(() => {
    if (!data) return null;
    const only = favorites && !data.count;
    return makeLayout({
      width: view.w, height: view.h, rem: view.rem, safe: view.safe, foot: view.foot,
      count: only ? data.second : data.count,
      second: only ? 0 : data.second,
      lead: data.shelf ? 0 : data.lead, wide: data.key === "continue", heading: !!query.personId || both,
      caption: true, bar, shelf: data.shelf,
    });
  }, [data, view, favorites, both, query.personId, bar]);

  const source = useMemo<WallSource | null>(() => {
    if (!data || !layout) return null;
    const titles = data.shelf
      ? data.shelf.rows.map((r) => ({ text: t(r.kind === "continue" ? "continue" : "recent"), sub: t("seeAll") }))
      : both
      ? [{ text: t("favoriteFilms"), sub: String(data.count) }, { text: t("favoritePeople"), sub: String(data.second) }]
      : personName
        ? [{ text: personName, sub: t("titleCount", { count: data.count }) }]
        : [];
    return {
      key: data.key, domain: domain.id, scope: data.shelf || query.tab !== "all" || query.personId ? undefined : query.libraryId || EVERY, layout, item: data.item, indexOf: data.indexOf, request: data.request,
      headings: titles.map((h, i) => ({ ...h, x: layout.pad, y: layout.headings[i] ?? 0 })),
    };
  }, [data, layout, both, personName, query.tab, query.personId, query.libraryId, domain, t]);

  // ── hand the list to the stage; remember where we were on each list
  useLayoutEffect(() => {
    if (!source || fallback) return;
    const s = getStage();
    const known = s.wallKey === source.key;
    const saved = !known && (arrivedByHistory() || firstLoadRestores()) ? Number(sessionStorage.getItem(scrollKey(source.key)) ?? 0) : 0;
    s.setWall(source, source.item(0)?.box ? shelfScroll(source, s.wallScope, saved) : saved);
  }, [source, fallback]);

  // first visit on a slow server: quiet empty frames instead of a black page
  useLayoutEffect(() => {
    if (!loading || fallback || wants || getStage().wallKey) return;
    const shape = makeLayout({ width: view.w, height: view.h, rem: view.rem, safe: view.safe, count: 60, caption: true, bar });
    getStage().setWall({ key: "loading", domain: domain.id, layout: shape, item: () => null, indexOf: () => -1, request: () => {} });
  }, [loading, fallback, wants, view, bar, domain]);

  const mounted = !!source && !fallback;
  useLayoutEffect(() => {
    if (!mounted || !scroller.current || !slab.current) return;
    const s = getStage();
    const detach = s.attachWall({ scroller: scroller.current, slab: slab.current });
    if (s.isKeyed && s.selection >= 0) focusTile(s.selection); // came back by keyboard: carry on from there
    return detach;
  }, [mounted]);

  // ── invisible links for the rows on screen (keyboard, middle click, screen readers)
  const [band, setBand] = useState<[number, number]>([0, 2]); // in half screens
  const key = source?.key;
  useEffect(() => {
    const el = scroller.current;
    if (!el || !key) return;
    let id = 0;
    const update = () => {
      id = 0;
      const n = Math.floor(el.scrollTop / Math.max(1, el.clientHeight / 2));
      setBand((b) => (b[0] === n ? b : [n, n + 3]));
      sessionStorage.setItem(scrollKey(key), String(Math.round(el.scrollTop)));
    };
    const on = () => {
      id ||= window.setTimeout(update, 90);
    };
    update();
    el.addEventListener("scroll", on, { passive: true });
    return () => {
      clearTimeout(id);
      el.removeEventListener("scroll", on);
    };
  }, [key, mounted]);

  const links = useMemo(() => {
    if (!data || !layout) return [];
    const half = view.h / 2;
    return layout.range((band[0] - 0.5) * half, (band[1] + 0.5) * half).flatMap((i) => {
      const item = data.item(i);
      return item ? [{ i, item, r: layout.rect(i) }] : [];
    });
  }, [data, layout, band, view.h]);

  // ── opening
  const open = useCallback(
    (index: number) => {
      const item = data?.item(index);
      if (!item) return;
      if (item.box) {
        getStage().select(-1);
        setQuery({ libraryId: item.id }, true);
        return;
      }
      const href = sceneHref(item);
      setPanel(null);
      markOpenedFromWall();
      getStage().openFromWall(index);
      router.push(href);
    },
    [data, router, setQuery],
  );

  const indexAt = (x: number, y: number) => (layout ? layout.hit(x, y + (scroller.current?.scrollTop ?? 0)) : -1);
  const openMenu = useCallback(
    (index: number, x: number, y: number) => {
      const entry = data?.entry(index);
      if (entry) setMenu({ entry, x, y });
    },
    [data],
  );

  useWallKeys({ layout, data, open, openMenu, leave: scoped && query.tab === "all" ? toShelf : null, disabled: hidden || fallback || !!menu });

  // warm the route of whatever is under the slab, or the films in the box that is pointed at
  const ready = useCallback((id: string) => void warm(id).then((posters) => getStage().preload(posters)), [warm]);
  useEffect(() => {
    let last = "";
    let id = 0;
    const off = getStage().subscribeHover(() => {
      const h = getStage().getHover();
      if (!h || h.item.id === last) return;
      last = h.item.id;
      clearTimeout(id);
      if (h.item.box) id = window.setTimeout(ready, 60, h.item.id);
      else router.prefetch(sceneHref(h.item));
    });
    return () => {
      clearTimeout(id);
      off();
    };
  }, [router, ready]);

  const longPress = useRef(0);
  const total = data ? (data.shelf?.boxes ?? 0) + data.count + data.second : 0;
  const label = shelf && libraries ? t("libraries", { count: libraries!.length - 1 }) : query.tab === "actors" ? t("personCount", { count: total }) : t("titleCount", { count: data?.count ?? 0 });

  return (
    <div data-domain-home={domain.id} className="absolute inset-0">
      <h1 className="sr-only">{personName ? t("filmsOf", { name: personName }) : t(TAB_LABEL[query.tab])}</h1>
      <p className="sr-only" aria-live="polite">{data ? label : ""}</p>
      <WallControls
        query={query} onChange={(patch) => setQuery(patch)} shelf={wants && many}
        scope={scoped && (
          <LibrarySwitch
            shelf={libraries!} value={query.libraryId || EVERY} films={query.tab === "all"} whole={!query.search && !filterCount(query)} open={switching} onOpenChange={setSwitching}
            onPick={(libraryId) => {
              setSwitching(false);
              setQuery({ libraryId });
            }}
            onBack={query.tab === "all" ? toShelf : null}
          />
        )}
        count={!data ? null : query.tab === "actors" ? total : data.count} hidden={hidden}
        width={view.w} rem={view.rem} panel={panel} onPanel={setPanel}
      />
      <div
        ref={scroller}
        className={`absolute inset-0 overflow-y-auto overflow-x-hidden overscroll-contain outline-none [scrollbar-color:rgba(255,255,255,.22)_transparent] [scrollbar-width:thin] ${hidden ? "pointer-events-none" : ""}`}
        onClick={(e) => {
          if (fallback || e.defaultPrevented || e.button !== 0) return;
          if ((e.target as Element).closest("button")) return;
          if (longPress.current === -1) {
            longPress.current = 0;
            e.preventDefault();
            return;
          }
          if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; // the browser opens the link itself
          const onSlab = (e.target as Element).closest("[data-slab]");
          // clicks without a position come from the keyboard and assistive tech
          const link = Number((e.target as Element).closest("[data-wall-index]")?.getAttribute("data-wall-index") ?? -1);
          const i = onSlab ? getStage().selection : e.detail === 0 && link >= 0 ? link : indexAt(e.clientX, e.clientY);
          if (i < 0) return;
          e.preventDefault();
          open(i);
        }}
        onContextMenu={(e) => {
          if (fallback) return;
          const onSlab = (e.target as Element).closest("[data-slab]");
          const i = onSlab ? getStage().selection : indexAt(e.clientX, e.clientY);
          if (i < 0) return;
          e.preventDefault();
          openMenu(i, e.clientX, e.clientY);
        }}
        onTouchStart={(e) => {
          const p = e.touches[0];
          const i = indexAt(p.clientX, p.clientY);
          const box = data?.item(i);
          if (box?.box) ready(box.id);
          clearTimeout(longPress.current);
          if (i >= 0 && !fallback)
            longPress.current = window.setTimeout(() => {
              longPress.current = -1; // swallow the click that follows
              openMenu(i, p.clientX, p.clientY);
            }, 480);
        }}
        onTouchMove={() => {
          clearTimeout(longPress.current);
          longPress.current = 0;
        }}
        onTouchEnd={() => {
          if (longPress.current > 0) {
            clearTimeout(longPress.current);
            longPress.current = 0;
          }
        }}
      >
        {!fallback && (
          <div className="sticky left-0 top-0 z-10 h-0 w-0">
            <SlabActions
              ref={slab} entryAt={(i) => data?.entry(i) ?? null} actions={actions} onMenu={openMenu}
              onPlay={(e) => isTitle(e) && actions.play(e)}
            />
          </div>
        )}
        {!fallback && layout && total > 0 && (
          <ul className="relative m-0 list-none p-0" style={{ height: layout.contentHeight }}>
            {links.map(({ i, item, r }) => (
              <li key={item.key}>
                <a
                  href={item.box ? `${home}?libraryId=${item.id}` : sceneHref(item)}
                  data-wall-index={i}
                  tabIndex={i === links[0]?.i ? 0 : -1}
                  aria-label={item.box ? `${item.title}, ${t("films", { count: Number(item.box.note) })}` : ariaName(data?.entry(i) ?? null, item)}
                  draggable={false}
                  onFocus={(e) => {
                    if (e.currentTarget.matches(":focus-visible")) getStage().select(i);
                  }}
                  className="absolute outline-none"
                  style={{ left: r.x, top: r.y, width: r.w, height: r.h, WebkitTouchCallout: "none" }}
                />
              </li>
            ))}
            {data?.shelf?.rows.map((r, i) => (
              <li key={r.kind}>
                <Link
                  href={r.kind === "continue" ? `${home}?tab=continue` : `${home}?libraryId=${EVERY}`} className="focus-ring absolute block rounded-lg" aria-label={`${t(r.kind === "continue" ? "continue" : "recent")}, ${t("seeAll")}`}
                  style={{ left: layout.pad, top: layout.headings[i] - 0.3 * view.rem, width: "13rem", height: "2.1rem" }}
                />
              </li>
            ))}
            {query.personId && personName && layout.headings[0] !== undefined && (
              <li>
                <Link
                  href={`${people.page}/${query.personId}`} className="focus-ring absolute block rounded-lg" aria-label={personName}
                  style={{ left: layout.pad, top: layout.headings[0], width: "16rem", height: "2.2rem" }}
                />
              </li>
            )}
          </ul>
        )}
        {fallback && data && layout && total > 0 && shelf && libraries && <DomShelf shelf={libraries} data={data} layout={layout} actions={actions} onOpen={open} />}
        {fallback && data && layout && total > 0 && !shelf && <DomWall data={data} layout={layout} actions={actions} heading={personName ? t("filmsOf", { name: personName }) : undefined} />}
      </div>
      {!loading && !error && data && total === 0 && data.lead === 0 && !hidden && <EmptyWall query={query} onClear={() => setQuery({ ...clearFilters(query), search: "" })} />}
      {error && (
        <Notice title={t("failed")}>
          <NoticeButton onClick={retry}>{t("retry")}</NoticeButton>
        </Notice>
      )}
      <ItemMenu request={menu} onClose={() => setMenu(null)} actions={actions} />
      {actions.errorToast}
    </div>
  );
}

/** Marks a history entry made by opening a box. */
const FROM_SHELF = "kubbyShelf";

/** Where to show the shelf so that the box the films go back into is in view. */
function shelfScroll({ layout, item }: WallSource, scope: string | undefined, saved: number): number {
  if (!scope) return saved;
  for (let i = 0; i < layout.count; i++) {
    if (item(i)?.id !== scope) continue;
    const r = layout.rect(i);
    const y = Math.min(saved, r.y - layout.top);
    return Math.max(0, Math.min(Math.max(y, r.y + r.h - innerHeight + 24), layout.contentHeight - innerHeight));
  }
  return saved;
}

const TAB_LABEL = { all: "all", continue: "continue", favorites: "favoriteFilms", actors: "favoritePeople" } as const;

const ariaName = (e: WallEntry | null, item: StageItem) => (!e ? "" : !isTitle(e) ? e.person.name : e.movie.episode && item.label?.sub ? `${e.movie.title}, ${item.label.sub}` : e.movie.year ? `${e.movie.title} (${e.movie.year})` : e.movie.title);

let restored = false;
/** A reload should come back to the same row; a fresh visit starts at the top. */
function firstLoadRestores(): boolean {
  if (restored) return false;
  restored = true;
  const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
  return nav?.type === "reload" || nav?.type === "back_forward";
}

/** Focus follows the slab. The link may not be rendered yet while rows scroll in. */
function focusTile(i: number) {
  let tries = 12;
  const go = () => {
    const a = document.querySelector<HTMLElement>(`[data-wall-index="${i}"]`);
    if (a) a.focus({ preventScroll: true });
    else if (tries--) setTimeout(go, 40);
  };
  go();
}

function useWallKeys({ layout, data, open, openMenu, leave, disabled }: {
  layout: WallGeometry | null;
  data: WallData | null;
  open: (i: number) => void;
  openMenu: (i: number, x: number, y: number) => void;
  /** Esc with nothing selected. */
  leave: (() => void) | null;
  disabled: boolean;
}) {
  useEffect(() => {
    if (disabled || !layout || !data) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || !isWallPath(location.pathname)) return;
      const el = document.activeElement as HTMLElement | null;
      const typing = el?.matches("input, textarea, select, [contenteditable=true]");
      const stage = getStage();
      if (typing) {
        if (el!.id === WALL_SEARCH_ID && e.key === "ArrowDown" && layout.count) {
          e.preventDefault();
          el!.blur();
          stage.select(0);
          focusTile(0);
        }
        return;
      }
      if (modalOpen()) return;
      if (e.key === "/") {
        const input = document.getElementById(WALL_SEARCH_ID);
        if (input) {
          e.preventDefault();
          input.focus();
        }
        return;
      }
      const dir = ({ ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down" } as const)[e.key as "ArrowLeft"];
      const onControl = el && el !== document.body && !el.hasAttribute("data-wall-index");
      if (dir) {
        if (onControl && (dir === "left" || dir === "right")) return;
        e.preventDefault();
        const from = stage.selection;
        const to = from < 0 ? firstVisible(layout, stage.scrollTop) : layout.move(from, dir);
        stage.select(to);
        focusTile(to);
        return;
      }
      if (onControl) return;
      const page = e.key === "PageDown" || (e.key === " " && !e.shiftKey) ? 1 : e.key === "PageUp" || e.key === " " ? -1 : 0;
      if (page) {
        e.preventDefault();
        stage.select(-1);
        stage.scrollPage(page);
        return;
      }
      const i = stage.selection;
      if (e.key === "Enter" && i >= 0) {
        e.preventDefault();
        open(i);
      } else if (e.key === "ContextMenu" || (e.key === "F10" && e.shiftKey)) {
        const r = stage.getHover()?.rect;
        if (i >= 0 && r) {
          e.preventDefault();
          openMenu(i, r.x + r.w * 0.5, r.y + r.h * 0.4);
        }
      } else if (e.key === "Escape" && stage.isKeyed) {
        el?.blur();
        stage.select(-1);
      } else if (e.key === "Escape" && leave) {
        leave();
      } else if (e.key === "Home" || e.key === "End") {
        e.preventDefault();
        const to = e.key === "Home" ? 0 : layout.count - 1;
        stage.select(to);
        focusTile(to);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [layout, data, open, openMenu, leave, disabled]);
}

const firstVisible = (l: WallGeometry, scroll: number) => l.range(scroll + l.top, scroll + l.top + 10)[0] ?? 0;

// ── nothing to show ──────────────────────────────────────

function Notice({ title, hint, children }: { title: string; hint?: string; children?: React.ReactNode }) {
  return (
    <div className="pointer-events-none absolute inset-0 z-10 grid place-items-center px-8 text-center">
      <div className="pointer-events-auto flex flex-col items-center gap-2">
        <p className="text-[1.15rem] font-semibold text-white">{title}</p>
        {hint && <p className="max-w-[26rem] text-[0.95rem] text-[#b9b9c9]">{hint}</p>}
        {children && <div className="mt-3">{children}</div>}
      </div>
    </div>
  );
}

const NOTICE_BUTTON = "focus-ring inline-flex h-10 cursor-pointer items-center rounded-full bg-white/[0.1] px-5 text-[0.93rem] font-medium text-white transition-colors hover:bg-white/[0.17]";

function NoticeButton({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} className={NOTICE_BUTTON}>
      {children}
    </button>
  );
}

function EmptyWall({ query, onClear }: { query: WallQuery; onClear: () => void }) {
  const t = useWallWords();
  const isAdmin = useIsAdmin();
  const libraries = useWallLibraries();
  if (query.search || filterCount(query))
    return (
      <Notice title={query.tab === "actors" ? t("noMatchPeople") : t("noMatch")}>
        <NoticeButton onClick={onClear}>{t("clearAll")}</NoticeButton>
      </Notice>
    );
  if (query.tab === "favorites") return <Notice title={t("noFavorites")} hint={t("noFavoritesHint")} />;
  if (query.tab === "continue") return <Notice title={t("noContinue")} />;
  return (
    <Notice title={t("empty")} hint={libraries.length ? undefined : isAdmin ? t("emptyHint") : t("emptyHintUser")}>
      {!libraries.length && isAdmin && (
        <Link href="/dashboard/libraries" className={NOTICE_BUTTON}>
          {t("addLibrary")}
        </Link>
      )}
    </Notice>
  );
}
