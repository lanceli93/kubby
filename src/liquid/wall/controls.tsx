"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Dices, Search, X } from "lucide-react";
import { Glass, GlassButton, GlassSegmented } from "../glass";
import { FilterPanel } from "./filter-panel";
import { SortPanel } from "./sort-panel";
import type { WallQuery, WallTab } from "./query";

export type OpenPanel = "sort" | "filter" | null;

/** Top row of the wall: tabs in the middle; tonight, sort, filter and search on the right. */
export function WallControls({ query: q, onChange, libraries, count, hidden, width, rem, panel, onPanel }: {
  query: WallQuery;
  onChange: (patch: Partial<WallQuery>) => void;
  /** Names for the second row; null = no row. */
  libraries: { id: string; name: string; movieCount?: number }[] | null;
  count: number | null;
  /** A picture is open: the glass folds away. */
  hidden: boolean;
  width: number;
  rem: number;
  panel: OpenPanel;
  onPanel: (p: OpenPanel) => void;
}) {
  const t = useTranslations("wall");
  const th = useTranslations("home");
  const phone = width < 640;
  const compact = width / rem < 78; // icons only
  const roomy = width / rem > 104;
  const [searching, setSearching] = useState(false);
  const field = phone && (searching || !!q.search);

  const tabs = (
    <GlassSegmented<WallTab>
      layer="stage"
      label={t("view")}
      size={phone ? "sm" : "md"}
      value={q.tab}
      onChange={(tab) => onChange({ tab })}
      className={phone ? "[&_.lg-seg]:flex-1 flex w-full" : ""}
      items={[
        { value: "all", label: t("all") },
        { value: "continue", label: t("continue") },
        { value: "favorites", label: th("favorites") },
        { value: "actors", label: th("peopleTab") },
      ]}
    />
  );
  const tools = (
    <>
      {!q.personId && !phone && (
        <GlassButton layer="stage" href="/movies/recommend" icon={<Dices />} label={th("heroTonight")}>
          {roomy ? th("heroTonight") : undefined}
        </GlassButton>
      )}
      {q.tab !== "continue" && (
        <>
          <SortPanel query={q} onChange={onChange} compact={compact} open={panel === "sort"} onOpenChange={(o) => onPanel(o ? "sort" : null)} />
          {q.tab !== "favorites" && <FilterPanel query={q} onChange={onChange} count={count} compact={compact} open={panel === "filter"} onOpenChange={(o) => onPanel(o ? "filter" : null)} />}
        </>
      )}
    </>
  );
  const search = q.tab !== "continue" && (
    <SearchField
      key={q.tab === "actors" ? "people" : "films"}
      value={q.search}
      placeholder={q.tab === "actors" ? t("searchPeople") : t("searchFilms")}
      onChange={(s) => onChange({ search: s })}
      autoFocus={phone && searching}
      onLeave={() => setSearching(false)}
      className={phone ? "w-full" : compact ? "w-[11rem]" : roomy ? "w-[14.6rem]" : "w-[12rem]"}
    />
  );

  const scope = libraries && (
    <GlassSegmented
      layer="stage" size="sm" scroll label={t("library")} value={q.libraryId} onChange={(libraryId) => onChange({ libraryId })} className="h-[2.35rem] max-w-full text-[0.92rem]"
      items={[
        { value: "", label: t("allLibraries") },
        ...libraries.map((l) => ({
          value: l.id,
          label: <>{l.name}{q.tab === "all" && l.movieCount !== undefined && <small className="text-[0.94em] font-normal tabular-nums opacity-65">{l.movieCount}</small>}</>,
        })),
      ]}
    />
  );

  return (
    <div
      data-glass-hidden={hidden || undefined}
      className={`pointer-events-none fixed inset-x-0 top-0 z-20 transition-opacity ${hidden ? "opacity-0 duration-[90ms]" : "opacity-100 duration-150"}`}
    >
      {!q.personId && !phone && (
        <div className={`pointer-events-auto absolute top-[var(--lq-bar-top,1.25rem)] ${compact ? "left-[10.5rem]" : "left-1/2 -translate-x-1/2"}`}>{tabs}</div>
      )}
      {!phone && (
        <div className="pointer-events-auto absolute right-[1.9rem] top-[var(--lq-bar-top,1.25rem)] flex gap-[0.9rem]">
          {tools}
          {search}
        </div>
      )}
      {scope && (
        <div
          className={`pointer-events-auto absolute flex transition-opacity duration-100 ${phone ? "inset-x-3 top-[calc(var(--lq-bar-top,1.25rem)+6.15rem)]" : "left-[1.75rem] max-w-[calc(100%-3.5rem)] top-[calc(var(--lq-bar-top,1.25rem)+3.4rem)]"} ${phone && panel ? "opacity-0" : ""}`}
        >
          {scope}
        </div>
      )}
      {phone && (
        <>
          <div className="pointer-events-auto absolute right-3 top-[var(--lq-bar-top,1.25rem)] flex gap-[0.7rem]">
            {!field && tools}
            {!field && q.tab !== "continue" && <GlassButton layer="stage" icon={<Search />} label={t("search")} onClick={() => setSearching(true)} />}
          </div>
          {!q.personId && !field && <div className={`pointer-events-auto absolute inset-x-3 top-[calc(var(--lq-bar-top,1.25rem)+3.4rem)] flex transition-opacity duration-100 ${panel ? "opacity-0" : ""}`}>{tabs}</div>}
          {field && <div className="pointer-events-auto absolute inset-x-3 top-[calc(var(--lq-bar-top,1.25rem)+3.4rem)]">{search}</div>}
        </>
      )}
    </div>
  );
}

export const WALL_SEARCH_ID = "wall-search";

/** Filters the wall as you type; Enter opens the full search page. */
function SearchField({ value, placeholder, onChange, className, autoFocus, onLeave }: {
  value: string;
  placeholder: string;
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
          if (e.key === "Enter" && text.trim()) router.push(`/search?q=${encodeURIComponent(text.trim())}`);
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
