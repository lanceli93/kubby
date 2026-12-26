"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { Search, SlidersHorizontal, X } from "lucide-react";
import { GlassButton, GlassPopover } from "../glass";
import { clearFilters, filterCount, type WallQuery } from "./query";

interface Library {
  id: string;
  name: string;
  type: string;
  movieCount?: number;
}

interface FilterOptions {
  genres?: string[];
  tags?: string[];
  years?: number[];
  types?: string[];
}

const TIERS = ["SSS", "SS", "S", "A", "B", "C", "D", "E"];
const TIER_INK: Record<string, string> = {
  SSS: "text-amber-300", SS: "text-orange-400", S: "text-red-400", A: "text-purple-300", B: "text-blue-300",
};
/** Long lists start short; the search box or "more" opens the rest. */
const FEW_TAGS = 18;

const getJson = (u: string) => fetch(u).then((r) => r.json());

export function useCinemaLibraries(): Library[] {
  const { data } = useQuery<Library[]>({ queryKey: ["libraries"], queryFn: () => getJson("/api/libraries") });
  return useMemo(() => (Array.isArray(data) ? data.filter((l) => l.type === "movie") : []), [data]);
}

function useOptions(q: WallQuery, enabled: boolean): FilterOptions {
  const people = q.tab === "actors";
  const lib = q.libraryId ? `?libraryId=${q.libraryId}` : "";
  const films = useQuery<FilterOptions>({ queryKey: ["filters", q.libraryId], queryFn: () => getJson(`/api/filters${lib}`), enabled: enabled && !people && !q.personId });
  const cast = useQuery<FilterOptions>({ queryKey: ["people-filters", q.libraryId], queryFn: () => getJson(`/api/people-filters${lib}`), enabled: enabled && people });
  // a person's films: only what actually occurs in them
  const own = useQuery<{ genres?: string[]; tags?: string[]; year?: number }[]>({
    queryKey: ["movies", "person-filters", q.personId],
    queryFn: () => getJson(`/api/movies?personId=${q.personId}&includeGenres=true&limit=500`),
    enabled: enabled && !!q.personId,
  });
  return useMemo(() => {
    if (people) return cast.data ?? {};
    if (!q.personId) return films.data ?? {};
    const uniq = <T,>(v: T[]) => [...new Set(v)];
    const arr = (v: unknown) => (Array.isArray(v) ? (v as string[]) : []);
    const list = own.data ?? [];
    return {
      genres: uniq(list.flatMap((m) => arr(m.genres))).sort(),
      tags: uniq(list.flatMap((m) => arr(m.tags))).sort(),
      years: uniq(list.flatMap((m) => (m.year ? [m.year] : []))).sort((a, b) => b - a),
    };
  }, [people, q.personId, films.data, cast.data, own.data]);
}

function Chip({ on, onClick, children, className = "" }: { on: boolean; onClick: () => void; children: React.ReactNode; className?: string }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`focus-ring h-8 cursor-pointer whitespace-nowrap rounded-full px-3 text-[0.84rem] transition-colors ${
        on ? "bg-[#6366f1]/75 font-semibold text-white" : "bg-white/[0.07] text-[#dedee9] hover:bg-white/[0.14]"
      } ${className}`}
    >
      {children}
    </button>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-[0.78rem] font-semibold text-[#b9b9c9]">{title}</h3>
      <div className="flex flex-wrap gap-1.5">{children}</div>
    </section>
  );
}

/** Decades expand to years, so forty years do not fill the panel. */
function Years({ years, value, onChange }: { years: number[]; value: string[]; onChange: (v: string[]) => void }) {
  const t = useTranslations("wall");
  const [openDecade, setOpenDecade] = useState<number | null>(null);
  const decades = [...new Set(years.map((y) => Math.floor(y / 10) * 10))];
  const inDecade = (d: number) => years.filter((y) => Math.floor(y / 10) * 10 === d).map(String);
  const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((q) => q !== v) : [...list, v]);
  return (
    <>
      {decades.map((d) => {
        const all = inDecade(d);
        const picked = all.filter((y) => value.includes(y)).length;
        return (
          <Chip
            key={d}
            on={picked > 0}
            onClick={() => {
              if (picked) onChange(value.filter((y) => !all.includes(y)));
              else onChange([...value, ...all]);
              setOpenDecade(picked ? null : d);
            }}
          >
            {t("decade", { year: d })}
            {picked > 0 && picked < all.length ? ` · ${picked}` : ""}
          </Chip>
        );
      })}
      {openDecade !== null && (
        <div className="flex w-full flex-wrap gap-1.5 rounded-2xl bg-black/20 p-2">
          {inDecade(openDecade).map((y) => (
            <Chip key={y} on={value.includes(y)} onClick={() => onChange(toggle(value, y))} className="h-7 px-2.5 tabular-nums">
              {y}
            </Chip>
          ))}
        </div>
      )}
    </>
  );
}

function Tags({ tags, value, onChange }: { tags: string[]; value: string[]; onChange: (v: string[]) => void }) {
  const t = useTranslations("wall");
  const [text, setText] = useState("");
  const [all, setAll] = useState(false);
  const needle = text.trim().toLowerCase();
  const rest = tags.filter((g) => !value.includes(g) && (!needle || g.toLowerCase().includes(needle)));
  const shown = all ? rest : rest.slice(0, needle ? 60 : FEW_TAGS);
  return (
    <>
      {tags.length > FEW_TAGS && (
        <label className="flex h-8 w-full items-center gap-2 rounded-full bg-black/25 px-3 text-[0.84rem]">
          <Search className="h-3.5 w-3.5 opacity-60" />
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder={t("findTag")} aria-label={t("findTag")} className="w-full bg-transparent text-white outline-none placeholder:text-[#a4a4b6]" />
        </label>
      )}
      {[...value, ...shown].map((g) => (
        <Chip key={g} on={value.includes(g)} onClick={() => onChange(value.includes(g) ? value.filter((v) => v !== g) : [...value, g])}>
          {g}
        </Chip>
      ))}
      {!needle && !all && rest.length > shown.length && (
        <Chip on={false} onClick={() => setAll(true)} className="!bg-transparent text-[#b9c1ff]">
          {t("moreTags", { count: rest.length - shown.length })}
        </Chip>
      )}
    </>
  );
}

export function FilterPanel({ query: q, onChange, count, open, onOpenChange, compact }: {
  query: WallQuery;
  onChange: (patch: Partial<WallQuery>) => void;
  /** Items in the current result. */
  count: number | null;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  compact: boolean;
}) {
  const t = useTranslations("movies");
  const tw = useTranslations("wall");
  const libraries = useCinemaLibraries();
  const o = useOptions(q, open);
  const n = filterCount(q);
  const flip = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const people = q.tab === "actors";
  const limited = q.tab === "favorites"; // favourites only narrow by library
  return (
    <GlassPopover
      layer="stage"
      label={t("filter")}
      open={open}
      onOpenChange={onOpenChange}
      className="w-[27rem] !max-h-[min(38rem,calc(100dvh-7rem))] p-0"
      trigger={
        compact ? (
          <GlassButton layer="stage" icon={<SlidersHorizontal className={n ? "text-[#b9c1ff]" : ""} />} label={n ? `${t("filter")} (${n})` : t("filter")} />
        ) : (
          <GlassButton layer="stage" icon={<SlidersHorizontal className={n ? "text-[#b9c1ff]" : ""} />} label={t("filter")}>
            {n ? `${t("filter")} ${n}` : t("filter")}
          </GlassButton>
        )
      }
    >
      <div className="flex items-center justify-between px-5 pb-1 pt-4">
        <span aria-live="polite" className="text-[0.95rem] font-semibold text-white tabular-nums">
          {count === null ? "" : people ? t("actorsCount", { count }) : t("moviesCount", { count })}
        </span>
        <button
          type="button"
          disabled={!n}
          onClick={() => onChange(clearFilters(q))}
          className="focus-ring h-8 cursor-pointer rounded-full px-3 text-[0.84rem] font-medium text-[#b9c1ff] transition-opacity hover:bg-white/[0.07] disabled:pointer-events-none disabled:opacity-0"
        >
          {t("clearFilters")}
        </button>
      </div>
      <div className="flex flex-col gap-4 px-5 pb-5 pt-2">
        {q.studio && (
          <Section title={t("studio")}>
            <Chip on onClick={() => onChange({ studio: "" })}>
              <span className="flex items-center gap-1.5">
                {q.studio}
                <X className="h-3.5 w-3.5" />
              </span>
            </Chip>
          </Section>
        )}
        {!q.personId && libraries.length > 1 && (
          <Section title={tw("library")}>
            <Chip on={!q.libraryId} onClick={() => onChange({ libraryId: "" })}>
              {tw("allLibraries")}
            </Chip>
            {libraries.map((l) => (
              <Chip key={l.id} on={q.libraryId === l.id} onClick={() => onChange({ libraryId: q.libraryId === l.id ? "" : l.id })}>
                {l.name}
              </Chip>
            ))}
          </Section>
        )}
        {people && (
          <>
            <Section title={t("tier")}>
              {TIERS.map((r) => (
                <Chip key={r} on={q.tiers.includes(r)} onClick={() => onChange({ tiers: flip(q.tiers, r) })} className={`font-bold ${q.tiers.includes(r) ? "" : (TIER_INK[r] ?? "")}`}>
                  {r}
                </Chip>
              ))}
              <Chip on={q.tiers.includes("unrated")} onClick={() => onChange({ tiers: flip(q.tiers, "unrated") })}>
                {t("unrated")}
              </Chip>
            </Section>
            {!!o.types?.length && (
              <Section title={t("type")}>
                {o.types.map((v) => (
                  <Chip key={v} on={q.types.includes(v)} onClick={() => onChange({ types: flip(q.types, v) })}>
                    {["actor", "director", "writer", "producer"].includes(v) ? tw(`role.${v}`) : v}
                  </Chip>
                ))}
              </Section>
            )}
            {!!o.tags?.length && (
              <Section title={t("tags")}>
                <Tags tags={o.tags} value={q.personTags} onChange={(personTags) => onChange({ personTags })} />
              </Section>
            )}
          </>
        )}
        {!people && !limited && (
          <>
            {!!o.genres?.length && (
              <Section title={t("genres")}>
                {[...o.genres, ...q.genres.filter((g) => !o.genres!.includes(g))].map((g) => (
                  <Chip key={g} on={q.genres.includes(g)} onClick={() => onChange({ genres: flip(q.genres, g) })}>
                    {g}
                  </Chip>
                ))}
              </Section>
            )}
            {!!o.years?.length && (
              <Section title={t("year")}>
                <Years years={o.years} value={q.years} onChange={(years) => onChange({ years })} />
              </Section>
            )}
            {!!o.tags?.length && (
              <Section title={t("tags")}>
                <Tags tags={o.tags} value={q.tags} onChange={(tags) => onChange({ tags })} />
              </Section>
            )}
          </>
        )}
      </div>
    </GlassPopover>
  );
}
