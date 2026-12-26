"use client";

import { useState, useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { LiquidPage, LiquidSection } from "@/liquid/shell/liquid-page";
import { ConfirmDialog, ResetButton, SaveRow, useSettingsToast } from "@/liquid/settings/kit";
import { HeroMosaic, type MosaicMovie } from "@/components/home/hero-mosaic";
import {
  type HeroMosaicConfig,
  type MosaicStyle,
  type MosaicAngle,
  type MosaicFlow,
  DEFAULT_HERO_MOSAIC_CONFIG,
  MOSAIC_ANGLES,
} from "@/lib/hero-mosaic-config";
import type { UserPreferences } from "@/hooks/use-user-preferences";
import { useCurrentDomain } from "@/hooks/use-current-domain";

interface Library {
  id: string;
  name: string;
  type: string;
  movieCount?: number;
}

const STYLE_OPTIONS: MosaicStyle[] = ["poster", "fanart", "both"];
const ANGLE_OPTIONS: MosaicAngle[] = ["flat", "gentle", "classic", "steep", "reverse"];
const FLOW_OPTIONS: MosaicFlow[] = ["vertical", "horizontal"];
// Minimum-resolution presets — null (Any) plus the widths the endpoint filters on.
const RESOLUTION_OPTIONS: { value: number | null; key: string }[] = [
  { value: null, key: "resAny" },
  { value: 1280, key: "HD" },
  { value: 1920, key: "FHD" },
  { value: 2500, key: "2K" },
  { value: 3500, key: "4K" },
];

/** Option chip: selected = lighter fill and white text. */
function SegButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`cursor-pointer rounded-full px-4 py-1.5 text-[0.9rem] transition-colors ${
        active
          ? "bg-white/[0.18] font-medium text-white"
          : "bg-white/[0.07] text-[var(--lq-text-2)] hover:bg-white/[0.11] hover:text-foreground"
      }`}
    >
      {children}
    </button>
  );
}

const rangeClass = "w-full cursor-pointer disabled:cursor-not-allowed disabled:opacity-40";

/** The poster-wall config editor — preview + layout + per-library weights +
 *  filters. Shared by the Movie Wall and the TV Wall (both persist a
 *  HeroMosaicConfig against a domain-filtered library set). All state lives in
 *  the parent; this is a pure controlled view so each wall stays independent. */
function WallEditor({
  draft,
  patch,
  setLibWeight,
  customWeights,
  setCustomWeights,
  libraries,
  weightSum,
  previewMovies,
  libraryCountLabel,
}: {
  draft: HeroMosaicConfig;
  patch: (p: Partial<HeroMosaicConfig>) => void;
  setLibWeight: (id: string, w: number) => void;
  customWeights: boolean;
  setCustomWeights: React.Dispatch<React.SetStateAction<boolean>>;
  libraries: Library[];
  weightSum: number;
  previewMovies: MosaicMovie[];
  libraryCountLabel: (count: number) => string;
}) {
  const t = useTranslations("heroMosaic");
  const angleKey = (a: MosaicAngle) =>
    a === "flat" ? "angleFlat" : a === "gentle" ? "angleGentle" : a === "classic" ? "angleClassic" : a === "steep" ? "angleSteep" : "angleReverse";

  return (
    <>
      <LiquidSection title={t("preview")}>
        <div className="relative aspect-[21/9] overflow-hidden rounded-[1rem] bg-[#0a0a0f]">
          {previewMovies.length >= 8 ? (
            <HeroMosaic movies={previewMovies} config={draft} featuredEnabled={false} />
          ) : (
            <div className="absolute inset-0 flex items-center justify-center px-6 text-center text-[0.9rem] text-[var(--lq-text-2)]">
              {t("previewTooFew")}
            </div>
          )}
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0a0a0f] via-transparent" />
        </div>
      </LiquidSection>

      <LiquidSection title={t("layout")}>
        <div className="flex flex-col gap-5">
          <div>
            <p className="mb-2 text-[0.93rem] font-medium">{t("flow")}</p>
            <div className="flex flex-wrap gap-2">
              {FLOW_OPTIONS.map((f) => (
                <SegButton key={f} active={draft.flow === f} onClick={() => patch({ flow: f })}>
                  {t(f === "vertical" ? "flowVertical" : "flowHorizontal")}
                </SegButton>
              ))}
            </div>
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <div>
                <p className="text-[0.93rem] font-medium">{t("columnCount")}</p>
                <p className="text-[0.84rem] text-[var(--lq-text-2)]">{t("columnCountDesc")}</p>
              </div>
              <span className="font-mono text-[0.9rem] font-semibold">{draft.columnCount}</span>
            </div>
            <input
              type="range"
              min={8}
              max={24}
              step={1}
              value={draft.columnCount}
              onChange={(e) => patch({ columnCount: Number(e.target.value) })}
              className={rangeClass}
              style={{ accentColor: "var(--primary)" }}
            />
          </div>

          <div>
            <p className="mb-2 text-[0.93rem] font-medium">{t("style")}</p>
            <div className="flex flex-wrap gap-2">
              {STYLE_OPTIONS.map((s) => (
                <SegButton key={s} active={draft.style === s} onClick={() => patch({ style: s })}>
                  {t(s === "poster" ? "stylePoster" : s === "fanart" ? "styleFanart" : "styleBoth")}
                </SegButton>
              ))}
            </div>
          </div>

          <div>
            <p className="mb-2 text-[0.93rem] font-medium">{t("angle")}</p>
            <div className="flex flex-wrap gap-3">
              {ANGLE_OPTIONS.map((a) => {
                const active = draft.angle === a;
                return (
                  <button
                    key={a}
                    type="button"
                    aria-pressed={active}
                    onClick={() => patch({ angle: a })}
                    className="flex cursor-pointer flex-col items-center gap-1.5"
                  >
                    <div
                      className={`h-[2.5rem] w-[4rem] overflow-hidden rounded-[0.7rem] transition-colors ${
                        active ? "bg-white/[0.18]" : "bg-white/[0.07] hover:bg-white/[0.11]"
                      }`}
                    >
                      <div
                        className="flex h-full w-full items-center justify-center gap-0.5 [transform-origin:center]"
                        style={{ transform: MOSAIC_ANGLES[a].replace("1600px", "300px") }}
                      >
                        <div className="h-6 w-2 rounded-sm bg-white/30" />
                        <div className="h-6 w-2 rounded-sm bg-white/30" />
                        <div className="h-6 w-2 rounded-sm bg-white/30" />
                      </div>
                    </div>
                    <span className={`text-[0.8rem] ${active ? "text-foreground" : "text-[var(--lq-text-2)]"}`}>{t(angleKey(a))}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </LiquidSection>

      <LiquidSection title={t("libraryWeights")} description={t("libraryWeightsDesc")} actions={
        <label className="flex items-center gap-2.5 text-[0.9rem] text-[var(--lq-text-2)]">
          {t("customWeights")}
          <Switch checked={customWeights} onCheckedChange={setCustomWeights} />
        </label>
      }>
        <div className="flex flex-col gap-4">
          {libraries.map((lib) => {
            const w = draft.libraryWeights[lib.id] ?? 50;
            const pct = !customWeights || weightSum === 0 ? "—" : `${Math.round((w / weightSum) * 100)}%`;
            return (
              <div key={lib.id}>
                <div className="mb-1 flex items-center justify-between">
                  <div className="flex min-w-0 items-baseline gap-2">
                    <span className="truncate text-[0.93rem] font-medium">{lib.name}</span>
                    <span className="shrink-0 text-[0.8rem] text-[var(--lq-text-3)]">{libraryCountLabel(lib.movieCount ?? 0)}</span>
                  </div>
                  <span className="font-mono text-[0.9rem] text-[var(--lq-text-2)]">{pct}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={w}
                  disabled={!customWeights}
                  onChange={(e) => setLibWeight(lib.id, Number(e.target.value))}
                  className={rangeClass}
                  style={{ accentColor: "var(--primary)" }}
                />
              </div>
            );
          })}
        </div>
      </LiquidSection>

      <LiquidSection title={t("filters")}>
        <div className="flex flex-col gap-5">
          <div>
            <p className="mb-2 text-[0.93rem] font-medium">{t("yearRange")}</p>
            <div className="flex flex-wrap items-center gap-4">
              {([["yearFrom", "yearFrom"], ["yearTo", "yearTo"]] as const).map(([k, label]) => (
                <label key={k} className="flex items-center gap-2 text-[0.9rem] text-[var(--lq-text-2)]">
                  {t(label)}
                  <Input
                    type="number"
                    min={1900}
                    max={2100}
                    placeholder="—"
                    value={draft[k] ?? ""}
                    onChange={(e) => patch({ [k]: e.target.value === "" ? null : parseInt(e.target.value, 10) })}
                    className="h-10 w-28"
                  />
                </label>
              ))}
            </div>
          </div>
          <div>
            <p className="mb-2 text-[0.93rem] font-medium">{t("minResolution")}</p>
            <div className="flex flex-wrap gap-2">
              {RESOLUTION_OPTIONS.map((opt) => (
                <SegButton key={opt.key} active={draft.minWidth === opt.value} onClick={() => patch({ minWidth: opt.value })}>
                  {opt.value === null ? t("resAny") : opt.key}
                </SegButton>
              ))}
            </div>
          </div>
        </div>
      </LiquidSection>
    </>
  );
}

/** TV home poster wall. The cinema home is the stage wall now and has nothing to configure here. */
export default function HeroMosaicPage() {
  const t = useTranslations("heroMosaic");
  const tCommon = useTranslations("common");
  const queryClient = useQueryClient();
  const router = useRouter();
  const domain = useCurrentDomain();

  const { data: prefs } = useQuery<UserPreferences>({
    queryKey: ["userPreferences"],
    queryFn: () => fetch("/api/settings/personal-metadata").then((r) => r.json()),
  });

  const { data: allLibraries = [] } = useQuery<Library[]>({
    queryKey: ["libraries"],
    queryFn: () => fetch("/api/libraries").then((r) => r.json()),
  });
  // Positive allowlist so cinema/photo/music libraries can't leak into the TV mix.
  const tvLibraries = allLibraries.filter((lib) => lib.type === "tvshow");

  const [tvDraft, setTvDraft] = useState<HeroMosaicConfig>(DEFAULT_HERO_MOSAIC_CONFIG);
  const [tvCustomWeights, setTvCustomWeights] = useState(false);
  const [saving, setSaving] = useState(false);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const toast = useSettingsToast();
  const showToast = toast.show;

  // Cinema has no poster wall to configure any more: send direct visitors to a page that exists.
  useEffect(() => {
    if (domain !== "tv") router.replace("/preferences/card-badges");
  }, [domain, router]);

  useEffect(() => {
    if (prefs?.tvHeroMosaicConfig) {
      setTvDraft(prefs.tvHeroMosaicConfig);
      setTvCustomWeights(Object.keys(prefs.tvHeroMosaicConfig.libraryWeights ?? {}).length > 0);
    }
  }, [prefs]);

  const patchTv = (p: Partial<HeroMosaicConfig>) => setTvDraft((d) => ({ ...d, ...p }));
  const setTvLibWeight = (id: string, w: number) =>
    setTvDraft((d) => ({ ...d, libraryWeights: { ...d.libraryWeights, [id]: w } }));

  const tvEffectiveWeights: Record<string, number> = tvCustomWeights
    ? Object.fromEntries(tvLibraries.map((lib) => [lib.id, tvDraft.libraryWeights[lib.id] ?? 50]))
    : {};
  const tvWeightSum = Object.values(tvEffectiveWeights).reduce((s, w) => s + w, 0);

  // TV preview pool: a plain random draw (the endpoint has no year/resolution/weight filtering,
  // TV shows carry none per-title). placeholderData keeps the previous wall while a new draw loads.
  const { data: previewTvMovies = [] } = useQuery<MosaicMovie[]>({
    queryKey: ["tv-shows", "hero-wall", "preview"],
    queryFn: () => fetch("/api/tv/hero-wall?limit=60").then((r) => r.json()),
    placeholderData: (prev) => prev,
    staleTime: 30_000,
    enabled: domain === "tv",
  });

  const put = async (body: object, onOk?: () => void) => {
    setSaving(true);
    try {
      const res = await fetch("/api/settings/personal-metadata", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (res.ok) {
        onOk?.();
        showToast(t("saved"), true);
        queryClient.invalidateQueries({ queryKey: ["userPreferences"] });
        queryClient.invalidateQueries({ queryKey: ["tv-shows", "hero-wall"] });
      } else {
        showToast(t("failedToSave"), false);
      }
    } catch {
      showToast(t("failedToSave"), false);
    } finally {
      setSaving(false);
    }
  };

  const handleSave = () => put({ tvHeroMosaicConfig: { ...tvDraft, libraryWeights: tvEffectiveWeights } });

  const handleResetDefaults = () => {
    setResetConfirmOpen(false);
    return put({ tvHeroMosaicConfig: DEFAULT_HERO_MOSAIC_CONFIG }, () => {
      setTvDraft(DEFAULT_HERO_MOSAIC_CONFIG);
      setTvCustomWeights(false);
    });
  };

  if (domain !== "tv") return null;

  return (
    <LiquidPage title={t("title")} subtitle={t("tvWallSection")} width="text" actions={<ResetButton onClick={() => setResetConfirmOpen(true)} />}>
      <WallEditor
        draft={tvDraft}
        patch={patchTv}
        setLibWeight={setTvLibWeight}
        customWeights={tvCustomWeights}
        setCustomWeights={setTvCustomWeights}
        libraries={tvLibraries}
        weightSum={tvWeightSum}
        previewMovies={previewTvMovies}
        libraryCountLabel={(count) => t("showCount", { count })}
      />

      <SaveRow>
        <Button type="button" onClick={handleSave} disabled={saving}>
          {saving ? tCommon("loading") : tCommon("save")}
        </Button>
      </SaveRow>

      {toast.node}

      <ConfirmDialog
        open={resetConfirmOpen}
        onOpenChange={setResetConfirmOpen}
        title={t("resetDefaultsTitle")}
        desc={t("resetDefaultsDesc")}
        onConfirm={handleResetDefaults}
      />
    </LiquidPage>
  );
}
