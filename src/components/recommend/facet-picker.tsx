"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { Search } from "lucide-react";

/**
 * Multi-select for genres and tags inside the filter panel. Built for real
 * libraries: hundreds of TMDB keywords are sorted by film count, start with the
 * most used ones, and open up through the search field.
 */

export interface FacetOption {
  name: string;
  count: number;
}

/** More options than this get a search field. */
const SEARCH_FROM = 24;
const SEARCH_CAP = 80;
/** Same ordering as `a.localeCompare(b)`, without re-resolving the locale per call (10k-tag libraries). */
const collator = new Intl.Collator();

interface FacetPickerProps {
  label: string;
  searchPlaceholder: string;
  options: FacetOption[];
  selected: string[] | undefined;
  onChange: (next: string[] | undefined) => void;
  /** shown before each option name (e.g. "#" for tags) */
  prefix?: string;
}

export function FacetPicker({ label, searchPlaceholder, options, selected, onChange, prefix = "" }: FacetPickerProps) {
  const t = useTranslations("recommend");
  const [query, setQuery] = useState("");
  const picked = useMemo(() => selected ?? [], [selected]);

  // most-used first, then by name; lowercased once for the search
  const sorted = useMemo(
    () =>
      [...options]
        .sort((a, b) => b.count - a.count || collator.compare(a.name, b.name))
        .map((o) => ({ ...o, key: o.name.toLowerCase() })),
    [options]
  );
  const needle = query.trim().toLowerCase();
  const matches = useMemo(
    () => sorted.filter((o) => !picked.includes(o.name) && (!needle || o.key.includes(needle))),
    [sorted, picked, needle]
  );
  const searchable = options.length > SEARCH_FROM;
  const shown = matches.slice(0, needle ? SEARCH_CAP : SEARCH_FROM);
  const rest = matches.length - shown.length;

  const toggle = (name: string) => {
    const next = picked.includes(name) ? picked.filter((v) => v !== name) : [...picked, name];
    onChange(next.length ? next : undefined);
  };
  const countOf = (name: string) => options.find((o) => o.name === name)?.count;

  return (
    <section className="rc-field">
      <h3>
        {label}
        {picked.length > 0 && (
          <button type="button" className="rc-link focus-ring" onClick={() => onChange(undefined)}>
            {t("clear")}
          </button>
        )}
      </h3>
      {searchable && (
        <label className="rc-find">
          <Search aria-hidden />
          <input
            value={query}
            placeholder={searchPlaceholder}
            aria-label={searchPlaceholder}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter" || e.nativeEvent.isComposing || !needle || !matches.length) return;
              e.preventDefault();
              toggle(matches[0].name);
              setQuery("");
            }}
          />
        </label>
      )}
      <div className="rc-chips">
        {[...picked.map((name) => ({ name, count: countOf(name) })), ...shown].map((o, i) => (
          <button
            key={o.name}
            type="button"
            className="rc-chip-btn focus-ring"
            aria-pressed={i < picked.length}
            onClick={() => toggle(o.name)}
          >
            <span className="min-w-0 truncate">
              {prefix}
              {o.name}
            </span>
            {o.count != null && <small>{o.count}</small>}
          </button>
        ))}
      </div>
      {needle && !matches.length && <p className="rc-note">{t("noMatches")}</p>}
      {rest > 0 && <p className="rc-note">{t("moreMatches", { count: rest })}</p>}
    </section>
  );
}
