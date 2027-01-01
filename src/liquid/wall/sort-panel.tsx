"use client";

import { ArrowDownWideNarrow, ArrowUpNarrowWide } from "lucide-react";
import { useTranslations } from "next-intl";
import { GlassButton, GlassPopover, GlassSegmented } from "../glass";
import { useUserPreferences } from "@/hooks/use-user-preferences";
import { useWallDomain } from "./domain";
import { TILES } from "./kinds";
import type { WallQuery } from "./query";

interface Option {
  value: string;
  label: string;
  /** Rating dimension, for "personal rating · Plot". */
  dimension?: string;
}

/** What the current list can be sorted by. */
export function useSortOptions(q: WallQuery): Option[] {
  const t = useTranslations("movies");
  const { data: prefs } = useUserPreferences();
  const { sorts, title, person, words: ns } = useWallDomain();
  const own = useTranslations(ns);
  const words = (list: readonly Option[]) => list.map((o) => ({ ...o, label: own.has(`sort.${o.label}`) ? own(`sort.${o.label}`) : t(o.label) }));
  const byPart = (names: readonly string[]) => names.map((d) => ({ value: "personalRating", label: d, dimension: d }));
  if (q.tab === "actors") return [...words(sorts.people[0]), ...byPart(TILES[person].dimensions?.(prefs).names ?? []), ...words(sorts.people[1])];
  if (q.tab === "favorites") return words(sorts.favorites);
  if (q.tab === "songs") return words(sorts.songs ?? []);
  return [...words(sorts.titles[0]), ...byPart(TILES[title].dimensions?.(prefs).names ?? []), ...words(sorts.titles[1]), ...(q.personId ? words(sorts.ofPerson) : [])];
}

const ASC_FIRST = new Set(["name", "title"]);

export function SortPanel({ query: q, onChange, open, onOpenChange, compact }: {
  query: WallQuery;
  onChange: (patch: Partial<WallQuery>) => void;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  compact: boolean;
}) {
  const t = useTranslations("movies");
  const options = useSortOptions(q);
  const people = q.tab === "actors";
  const songs = q.tab === "songs";
  const sort = songs ? q.songSort : people ? q.personSort : q.sort;
  const order = songs ? q.songOrder : people ? q.personOrder : q.order;
  const dimension = songs ? "" : people ? q.personDimension : q.dimension;
  const isOn = (o: Option) => o.value === sort && (o.dimension ?? "") === dimension;
  const current = options.find(isOn) ?? options[0];
  const set = (s: string, d: string, o: "asc" | "desc") =>
    onChange(songs ? { songSort: s, songOrder: o } : people ? { personSort: s, personDimension: d, personOrder: o } : { sort: s, dimension: d, order: o });

  const icon = order === "asc" ? <ArrowUpNarrowWide /> : <ArrowDownWideNarrow />;
  return (
    <GlassPopover
      layer="stage"
      label={t("sortBy")}
      open={open}
      onOpenChange={onOpenChange}
      className="w-[15.5rem] p-2"
      trigger={
        compact ? (
          <GlassButton layer="stage" icon={icon} label={`${t("sortBy")}: ${current.label}`} />
        ) : (
          <GlassButton layer="stage" icon={icon} label={`${t("sortBy")}: ${current.label}`}>
            <span className="max-w-[8rem] truncate">{current.label}</span>
          </GlassButton>
        )
      }
    >
      <ul role="listbox" aria-label={t("sortBy")} className="flex flex-col">
        {options.map((o) => {
          const on = isOn(o);
          return (
            <li key={o.value + (o.dimension ?? "")} role="option" aria-selected={on}>
              <button
                type="button"
                onClick={() => set(o.value, o.dimension ?? "", ASC_FIRST.has(o.value) ? "asc" : "desc")}
                className={`focus-ring flex h-9 w-full cursor-pointer items-center rounded-[0.9rem] text-left text-[0.9rem] transition-colors ${o.dimension ? "pl-7 text-[0.85rem]" : "pl-3.5"} pr-3 ${
                  on ? "bg-white/[0.12] font-semibold text-white" : "text-[#dedee9] hover:bg-white/[0.07]"
                }`}
              >
                {o.label}
              </button>
            </li>
          );
        })}
      </ul>
      <GlassSegmented
        className="mt-2 flex w-full [&_.lg-seg]:flex-1"
        variant="quiet"
        size="sm"
        label={t("sortOrder")}
        value={order}
        onChange={(v) => set(sort, dimension, v)}
        items={[
          { value: "desc", label: t("descending") },
          { value: "asc", label: t("ascending") },
        ]}
      />
    </GlassPopover>
  );
}
