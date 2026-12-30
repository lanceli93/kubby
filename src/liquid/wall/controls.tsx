"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Dices, Search, X } from "lucide-react";
import { Glass, GlassButton, GlassSegmented } from "../glass";
import { useWallDomain, useWallWords } from "./domain";
import { FilterPanel } from "./filter-panel";
import { SortPanel } from "./sort-panel";
import { libraryOf, type WallQuery, type WallTab } from "./query";

export type OpenPanel = "sort" | "filter" | null;

/** Narrower than this (rem) the library name gets a row of its own. */
export const COMPACT = 78;
/** The same for the other steps, measured with the longest labels: words next to the icons, all words and a wide search field, a search field at all. */
const WORDS = 100, ROOMY = 118, NARROW = 57;

/** Top row of the wall: the library on the left, tabs in the middle; tonight, sort, filter and search on the right. */
export function WallControls({ query: q, onChange, scope, shelf, count, hidden, width, rem, panel, onPanel }: {
  query: WallQuery;
  onChange: (patch: Partial<WallQuery>) => void;
  /** Title of the wall that switches the library; null where it makes no difference. */
  scope: React.ReactNode;
  /** The libraries are on screen: nothing to sort or filter yet. */
  shelf: boolean;
  count: number | null;
  /** A picture is open: the glass folds away. */
  hidden: boolean;
  width: number;
  rem: number;
  panel: OpenPanel;
  onPanel: (p: OpenPanel) => void;
}) {
  const t = useWallWords();
  const th = useTranslations("home");
  const all = useTranslations();
  const { tonight, tabs: views, filters, Tool, searchPage } = useWallDomain();
  const phone = width < 640;
  const w = width / rem;
  const compact = w < COMPACT;
  const icons = w < WORDS;
  const roomy = w > ROOMY;
  const narrow = !phone && w < NARROW; // small tablets: the search field opens over the tabs
  const [searching, setSearching] = useState(false);
  const field = (phone || narrow) && (searching || !!q.search);

  const tabs = (
    <GlassSegmented<WallTab>
      layer="stage"
      label={t("view")}
      size={phone || w < 49 ? "sm" : "md"}
      value={q.tab}
      onChange={(tab) => onChange({ tab })}
      className={phone ? "[&_.lg-seg]:flex-1 flex w-full" : ""}
      items={views.map(([value, label]) => ({ value, label: all(label) }))}
    />
  );
  const tools = (
    <>
      {tonight && !q.personId && !phone && w >= 49 && (
        <GlassButton layer="stage" href={tonight} icon={<Dices />} label={th("heroTonight")}>
          {roomy ? th("heroTonight") : undefined}
        </GlassButton>
      )}
      {q.tab !== "continue" && !shelf && (
        <>
          <SortPanel query={q} onChange={onChange} compact={icons} open={panel === "sort"} onOpenChange={(o) => onPanel(o ? "sort" : null)} />
          {filters && q.tab !== "favorites" && <FilterPanel query={q} onChange={onChange} count={count} compact={icons} open={panel === "filter"} onOpenChange={(o) => onPanel(o ? "filter" : null)} />}
        </>
      )}
      {Tool && <Tool libraryId={libraryOf(q)} />}
    </>
  );
  const search = q.tab !== "continue" && (
    <SearchField
      key={q.tab === "actors" ? "people" : q.tab === "songs" ? "songs" : "films"}
      value={q.search}
      placeholder={t(q.tab === "actors" ? "searchPeople" : q.tab === "songs" ? "searchSongs" : "searchFilms")}
      page={searchPage}
      onChange={(s) => onChange({ search: s })}
      autoFocus={field && searching}
      onLeave={() => setSearching(false)}
      className={phone || narrow ? "w-full" : compact ? "w-[11rem]" : roomy ? "w-[14.6rem]" : "w-[12rem]"}
    />
  );
  const opener = q.tab !== "continue" && <GlassButton layer="stage" icon={<Search />} label={t("search")} onClick={() => setSearching(true)} />;

  return (
    <div
      data-glass-hidden={hidden || undefined}
      className={`pointer-events-none fixed inset-x-0 top-0 z-20 transition-opacity ${hidden ? "opacity-0 duration-[90ms]" : "opacity-100 duration-150"}`}
    >
      {!q.personId && !phone && !(narrow && field) && (
        <div className={`pointer-events-auto absolute top-[var(--lq-bar-top,1.25rem)] ${compact ? "left-[10.5rem]" : "left-1/2 -translate-x-1/2"}`}>{tabs}</div>
      )}
      {!phone && (
        <div className="pointer-events-auto absolute right-[1.9rem] top-[var(--lq-bar-top,1.25rem)] flex gap-[0.9rem]">
          {!(narrow && field) && tools}
          {narrow ? !field && opener : search}
        </div>
      )}
      {narrow && field && <div className="pointer-events-auto absolute left-[10.5rem] right-[1.9rem] top-[var(--lq-bar-top,1.25rem)]">{search}</div>}
      {scope && (
        <div
          className={`pointer-events-auto absolute flex gap-[0.45rem] transition-opacity duration-100 ${
            phone ? "inset-x-3 top-[calc(var(--lq-bar-top,1.25rem)+6.35rem)]" : compact ? "left-[1.75rem] max-w-[calc(100%-3.5rem)] top-[calc(var(--lq-bar-top,1.25rem)+3.4rem)]" : "left-[11.2rem] max-w-[calc(50%-24rem)] top-[var(--lq-bar-top,1.25rem)]"
          } ${phone && panel ? "opacity-0" : ""}`}
        >
          {scope}
        </div>
      )}
      {phone && (
        <>
          <div className="pointer-events-auto absolute right-3 top-[var(--lq-bar-top,1.25rem)] flex gap-[0.7rem]">
            {!field && tools}
            {!field && opener}
          </div>
          {!q.personId && !field && <div className={`pointer-events-auto absolute inset-x-3 top-[calc(var(--lq-bar-top,1.25rem)+3.4rem)] flex transition-opacity duration-100 ${panel ? "opacity-0" : ""}`}>{tabs}</div>}
          {field && <div className="pointer-events-auto absolute inset-x-3 top-[calc(var(--lq-bar-top,1.25rem)+3.4rem)]">{search}</div>}
        </>
      )}
    </div>
  );
}

export const WALL_SEARCH_ID = "wall-search";

/** Filters the wall as you type; Enter opens the full search page, where that knows these things. */
function SearchField({ value, placeholder, page, onChange, className, autoFocus, onLeave }: {
  value: string;
  placeholder: string;
  page: boolean;
  onChange: (s: string) => void;
  className: string;
  autoFocus?: boolean;
  onLeave?: () => void;
}) {
  const t = useTranslations("wall");
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [text, setText] = useState(value);
  const [sent, setSent] = useState(value);
  // changed from outside (cleared, back button)
  if (value !== sent) {
    setSent(value);
    setText(value);
  }
  useEffect(() => {
    if (text === sent) return;
    const id = setTimeout(() => {
      setSent(text);
      onChange(text.trim() ? text : "");
    }, 220);
    return () => clearTimeout(id);
  }, [text, sent, onChange]);
  const clear = () => {
    setText("");
    setSent("");
    onChange("");
  };
  return (
    <Glass as="label" shape="pill" layer="stage" className={`flex h-[2.75rem] cursor-text items-center gap-2 px-4 ${className}`}>
      <Search aria-hidden className="h-4 w-4 flex-none opacity-80" />
      <input
        id={WALL_SEARCH_ID}
        ref={input}
        value={text}
        autoFocus={autoFocus}
        spellCheck={false}
        autoComplete="off"
        enterKeyHint="search"
        placeholder={placeholder}
        aria-label={placeholder}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => !text && onLeave?.()}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === "Enter" && page && text.trim()) router.push(`/search?q=${encodeURIComponent(text.trim())}`);
          if (e.key === "Escape") {
            e.stopPropagation();
            clear();
            input.current?.blur();
          }
        }}
        className="min-w-0 flex-1 bg-transparent text-[0.93rem] text-white outline-none placeholder:text-[rgba(240,240,248,.66)]"
      />
      {text && (
        <button type="button" aria-label={t("clear")} onClick={clear} className="focus-ring -mr-1.5 grid h-7 w-7 flex-none cursor-pointer place-items-center rounded-full text-white/75 hover:text-white">
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </Glass>
  );
}
