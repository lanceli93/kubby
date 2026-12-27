"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { SlidersHorizontal, X } from "lucide-react";
import { GlassButton, GlassPopover, GlassSegmented } from "@/liquid/glass";
import { RECOMMEND_PRESET_ORDER } from "@/lib/recommend/presets";
import type {
  RecommendFilters,
  RecommendMix,
  RecommendPreset,
  RecommendTheme,
} from "@/lib/recommend/types";
import { FacetPicker, type FacetOption } from "./facet-picker";

/**
 * Controls of the recommend page, in the header row: presets, then one filter
 * button with everything else in its panel. What currently narrows the pool
 * shows as removable chips underneath. Lives OUTSIDE the scene's 3D subtree
 * (backdrop-filter dies under preserve-3d).
 */

const RUNTIME_OPTIONS = [0, 90, 120, 150];
const MIX_OPTIONS: RecommendMix[] = ["movies", "mixed", "actors", "clips"];
const WATCHED_OPTIONS = ["unwatched", "any", "watched"] as const;
const THEMES: RecommendTheme[] = ["vortex", "tabletop"];

/** Count that eases to its new value (writes textContent — no re-renders). */
function AnimatedNumber({ value }: { value: number }) {
  const ref = useRef<HTMLElement>(null);
  const shown = useRef<number | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const from = shown.current;
    if (from === null || from === value) {
      el.textContent = String(value);
      shown.current = value;
      return;
    }
    const t0 = performance.now();
    let raf = 0;
    const step = () => {
      const t = Math.min(1, (performance.now() - t0) / 300);
      const v = Math.round(from + (value - from) * (1 - Math.pow(1 - t, 3)));
      el.textContent = String(v);
      shown.current = v;
      if (t < 1) raf = requestAnimationFrame(step);
    };
    step();
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return <b ref={ref} className="mx-0.5 font-bold tabular-nums text-white" />;
}

interface PoolCountProps {
  mix: RecommendMix;
  movieCount: number;
  actorCount: number | null;
  /** eligible video bookmarks (clips) — counted instead of movies on the clips deck */
  clipCount: number | null;
}

/** "269 candidates · 165 actors · 45 clips", for the current deck. */
export function PoolCount({ mix, movieCount, actorCount, clipCount }: PoolCountProps) {
  const t = useTranslations("recommend");
  if (mix === "clips")
    return (
      <span>
        {t.rich("candidatesClips", { count: clipCount ?? 0, b: () => <AnimatedNumber value={clipCount ?? 0} /> })}
      </span>
    );
  return (
    <span>
      {t.rich("candidates", { count: movieCount, b: () => <AnimatedNumber value={movieCount} /> })}
      {mix !== "movies" && actorCount != null && ` · ${t("actorsCount", { count: actorCount })}`}
      {mix === "mixed" && !!clipCount && ` · ${t("clipsCount", { count: clipCount })}`}
    </span>
  );
}

function Field({ label, value, children }: { label: string; value?: ReactNode; children: ReactNode }) {
  return (
    <section className="rc-field">
      <h3>
        {label}
        {value}
      </h3>
      {children}
    </section>
  );
}

interface FilterBarProps extends Omit<PoolCountProps, "mix" | "movieCount"> {
  filters: RecommendFilters;
  onChange: (next: RecommendFilters) => void;
  onPreset: (preset: RecommendPreset) => void;
  onReset: () => void;
  /** movie libraries only; the picker shows when there are 2+ */
  libraries: { id: string; name: string }[];
  genres: FacetOption[];
  tags: FacetOption[];
  movieCount: number | null;
  theme: RecommendTheme;
  onTheme: (theme: RecommendTheme) => void;
}

export function FilterBar({
  filters,
  onChange,
  onPreset,
  onReset,
  libraries,
  genres,
  tags,
  movieCount,
  actorCount,
  clipCount,
  theme,
  onTheme,
}: FilterBarProps) {
  const t = useTranslations("recommend");
  const closedAt = useRef(0);
  const mix = filters.mix ?? "mixed";
  const watched = filters.watched ?? "unwatched";
  const minRating = filters.minRating ?? 0;
  const maxRuntime = filters.maxRuntime ?? 0;
  const set = (patch: Partial<RecommendFilters>) => onChange({ ...filters, ...patch });
  const without = (list: string[] | undefined, v: string) => {
    const next = (list ?? []).filter((x) => x !== v);
    return next.length ? next : undefined;
  };

  const library = libraries.find((l) => l.id === filters.libraryId);
  const chips: { key: string; label: string; remove: Partial<RecommendFilters> }[] = [
    ...(library ? [{ key: "lib", label: library.name, remove: { libraryId: undefined } }] : []),
    ...(filters.genres ?? []).map((g) => ({ key: `g:${g}`, label: g, remove: { genres: without(filters.genres, g) } })),
    ...(filters.tags ?? []).map((g) => ({ key: `t:${g}`, label: `#${g}`, remove: { tags: without(filters.tags, g) } })),
    ...(minRating ? [{ key: "rating", label: `★ ${minRating.toFixed(1)}+`, remove: { minRating: undefined } }] : []),
    ...(maxRuntime ? [{ key: "runtime", label: t("runtimeMax", { min: maxRuntime }), remove: { maxRuntime: undefined } }] : []),
    ...(filters.yearFrom != null || filters.yearTo != null
      ? [{ key: "years", label: `${filters.yearFrom ?? ""}–${filters.yearTo ?? ""}`, remove: { yearFrom: undefined, yearTo: undefined } }]
      : []),
  ];
  // a preset may set a limit that is not one of the usual steps
  const runtimes = RUNTIME_OPTIONS.includes(maxRuntime) ? RUNTIME_OPTIONS : [...RUNTIME_OPTIONS, maxRuntime].sort((a, b) => a - b);

  return (
    <div className="rc-controls">
      <div className="rc-row">
        <GlassSegmented<RecommendPreset>
          label={t("presetsLabel")}
          value={filters.preset ?? null}
          onChange={onPreset}
          items={RECOMMEND_PRESET_ORDER.map((p) => ({ value: p, label: t(`presets.${p}`) }))}
          className="rc-presets"
        />
        <GlassPopover
          label={t("filters")}
          className="rc-panel"
          onOpenChange={(o) => {
            if (!o) closedAt.current = performance.now();
          }}
          trigger={
            <GlassButton
              icon={<SlidersHorizontal />}
              label={t("filters")}
              className="rc-filter-btn"
              // Closing hands focus back here; drop it, so Space draws a hand
              // instead of opening the panel again.
              onFocus={(e) => {
                if (performance.now() - closedAt.current < 500) e.currentTarget.blur();
              }}
            >
              {chips.length ? `${t("filters")} ${chips.length}` : t("filters")}
            </GlassButton>
          }
        >
          <div className="rc-panel-head">
            <span aria-live="polite">
              <PoolCount mix={mix} movieCount={movieCount ?? 0} actorCount={actorCount} clipCount={clipCount} />
            </span>
            <button type="button" className="rc-link focus-ring" onClick={onReset}>
              {t("reset")}
            </button>
          </div>
          <Field label={t("mixLabel")}>
            <GlassSegmented<RecommendMix>
              variant="quiet"
              size="sm"
              label={t("mixLabel")}
              value={mix}
              onChange={(m) => set({ mix: m })}
              items={MIX_OPTIONS.map((m) => ({ value: m, label: t(`mix.${m}`) }))}
              className="rc-fill"
            />
          </Field>
          <Field label={t("watchedLabel")}>
            <GlassSegmented
              variant="quiet"
              size="sm"
              label={t("watchedLabel")}
              value={watched}
              onChange={(w) => set({ watched: w })}
              items={WATCHED_OPTIONS.map((w) => ({ value: w, label: t(`watched.${w}`) }))}
              className="rc-fill"
            />
          </Field>
          <Field label={t("runtime")}>
            <GlassSegmented
              variant="quiet"
              size="sm"
              label={t("runtime")}
              value={String(maxRuntime)}
              onChange={(m) => set({ maxRuntime: Number(m) || undefined })}
              items={runtimes.map((m) => ({ value: String(m), label: m ? t("runtimeMax", { min: m }) : t("any") }))}
              className="rc-fill"
            />
          </Field>
          <Field
            label={t("minRating")}
            value={<b className="tabular-nums text-white">{minRating > 0 ? minRating.toFixed(1) : t("any")}</b>}
          >
            <input
              type="range"
              className="rc-range"
              min={0}
              max={9}
              step={0.5}
              value={minRating}
              aria-label={t("minRating")}
              style={{ "--p": `${(minRating / 9) * 100}%` } as React.CSSProperties}
              onChange={(e) => set({ minRating: Number(e.target.value) || undefined })}
            />
          </Field>
          {libraries.length > 1 && (
            <Field label={t("library")}>
              <div role="radiogroup" aria-label={t("library")} className="rc-chips">
                {[{ id: undefined, name: t("allLibraries") }, ...libraries].map((l) => (
                  <button
                    key={l.id ?? ""}
                    type="button"
                    role="radio"
                    aria-checked={l.id === library?.id}
                    className="rc-chip-btn focus-ring"
                    onClick={() => set({ libraryId: l.id })}
                  >
                    {l.name}
                  </button>
                ))}
              </div>
            </Field>
          )}
          {genres.length > 0 && (
            <FacetPicker
              label={t("genres")}
              searchPlaceholder={t("searchGenres")}
              options={genres}
              selected={filters.genres}
              onChange={(next) => set({ genres: next })}
            />
          )}
          {(tags.length > 0 || !!filters.tags?.length) && (
            <FacetPicker
              label={t("tags")}
              searchPlaceholder={t("searchTags")}
              options={tags}
              selected={filters.tags}
              onChange={(next) => set({ tags: next })}
              prefix="#"
            />
          )}
          <Field label={t("theme")}>
            <GlassSegmented<RecommendTheme>
              variant="quiet"
              size="sm"
              label={t("theme")}
              value={theme}
              onChange={onTheme}
              items={THEMES.map((th) => ({ value: th, label: t(`themes.${th}`) }))}
              className="rc-fill"
            />
          </Field>
        </GlassPopover>
      </div>
      {chips.length > 0 && (
        <div className="rc-active">
          {chips.map((c) => (
            <button
              key={c.key}
              type="button"
              className="rc-active-chip focus-ring"
              aria-label={t("removeFilter", { name: c.label })}
              onClick={() => set(c.remove)}
            >
              <span className="truncate">{c.label}</span>
              <X />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
