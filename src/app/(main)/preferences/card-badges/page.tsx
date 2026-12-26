"use client";

import { useState, useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, Film, User, Star } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCurrentDomain } from "@/hooks/use-current-domain";
import type { UserPreferences } from "@/hooks/use-user-preferences";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { getTier, getTierColor, getTierBorderColor, getTierGlow, type Tier } from "@/lib/tier";
import { TIER_LOOKS, tierIndex } from "@/liquid/stage/tiers";
import { LiquidPage, LiquidSection } from "@/liquid/shell/liquid-page";
import { ConfirmDialog, ResetButton, Row, Rows, SaveRow, useSettingsToast } from "@/liquid/settings/kit";

/* ── Resolution rules (mirrors getResolutionLabel in movie-card.tsx) ── */
const RESOLUTION_RULES: { min: number; unit: "width" | "height"; label: string }[] = [
  { min: 8000, unit: "width", label: "8K" },
  { min: 7000, unit: "width", label: "7K" },
  { min: 6000, unit: "width", label: "6K" },
  { min: 5000, unit: "width", label: "5K" },
  { min: 3500, unit: "width", label: "4K" },
  { min: 3000, unit: "width", label: "3K" },
  { min: 2500, unit: "width", label: "2K" },
  { min: 1920, unit: "width", label: "FHD" },
  { min: 1280, unit: "width", label: "HD" },
  { min: 576, unit: "height", label: "576P" },
  { min: 480, unit: "height", label: "480P" },
  { min: 360, unit: "height", label: "360P" },
  { min: 0, unit: "height", label: "240P" },
];

/* ── Tier rules ── */
const TIER_RULES: { minRating: number; tier: Tier }[] = [
  { minRating: 9.5, tier: "SSS" },
  { minRating: 9.0, tier: "SS" },
  { minRating: 8.5, tier: "S" },
  { minRating: 8.0, tier: "A" },
  { minRating: 7.0, tier: "B" },
  { minRating: 6.0, tier: "C" },
  { minRating: 5.0, tier: "D" },
  { minRating: 0, tier: "E" },
];

/* ── Abstract poster placeholder ── */
function PosterPlaceholder({ icon, className }: { icon: "movie" | "person"; className?: string }) {
  return (
    <div
      className={`flex items-center justify-center rounded-[0.7rem] ${className}`}
      style={{
        background:
          icon === "movie"
            ? "linear-gradient(150deg, #2b3446 0%, #3b2f59 100%)"
            : "linear-gradient(150deg, #232f45 0%, #342c52 100%)",
      }}
    >
      {icon === "movie" ? (
        <Film className="h-7 w-7 text-white/25" />
      ) : (
        <User className="h-7 w-7 text-white/25" />
      )}
    </div>
  );
}

/* ── Movie card preview ── */
function MovieCardPreview({
  showResolution,
  showRating,
  resolutionLabel,
  ratingValue,
}: {
  showResolution: boolean;
  showRating: boolean;
  resolutionLabel: string;
  ratingValue: number;
}) {
  return (
    <div className="relative" style={{ width: "7.5rem", height: "11.25rem" }}>
      <PosterPlaceholder icon="movie" className="h-full w-full" />
      {showResolution && (
        <div className="absolute left-1.5 top-1.5 rounded border border-white/30 bg-black/60 px-1.5 py-0.5 text-[0.625rem] font-bold uppercase tracking-wide text-white/90">
          {resolutionLabel}
        </div>
      )}
      {showRating && (
        <div className="absolute right-2 top-2 flex items-center gap-0.5 rounded-full bg-black/60 px-1.5 py-0.5">
          <Star className="h-3 w-3 fill-[var(--gold)] text-[var(--gold)]" />
          <span className="text-[0.6875rem] font-medium text-[var(--gold)]">{ratingValue.toFixed(1)}</span>
        </div>
      )}
    </div>
  );
}

/* ── Person card preview ── */
function PersonCardPreview({
  showTier,
  showRating,
  rating,
}: {
  showTier: boolean;
  showRating: boolean;
  rating: number;
}) {
  const tier = getTier(rating);
  return (
    <div className="relative" style={{ width: "7.5rem", height: "11.25rem" }}>
      <PosterPlaceholder icon="person" className="h-full w-full" />
      {showTier && (
        <div
          className={`absolute left-1.5 top-1.5 rounded border bg-black/60 px-1.5 py-0.5 text-[0.6875rem] font-black tracking-wider ${getTierColor(tier)} ${getTierBorderColor(tier)} ${getTierGlow(tier)}`}
        >
          {tier}
        </div>
      )}
      {showRating && (
        <div className="absolute right-1.5 top-1.5 flex items-center gap-0.5 rounded-full bg-black/60 px-1.5 py-0.5">
          <Star className="h-3 w-3 fill-[var(--gold)] text-[var(--gold)]" />
          <span className="text-[0.6875rem] font-medium text-[var(--gold)]">{rating.toFixed(1)}</span>
        </div>
      )}
    </div>
  );
}

/* ── Glass coating preview: the same tints the wall paints on a hovered poster ── */
const COAT_PREVIEWS: { rating: number; icon: "movie" | "person" }[] = [
  { rating: 9.7, icon: "movie" },
  { rating: 9.2, icon: "person" },
  { rating: 8.7, icon: "movie" },
  { rating: 8.2, icon: "person" },
  { rating: 7.5, icon: "movie" },
];

function CoatPreview({ rating, icon, enabled }: { rating: number; icon: "movie" | "person"; enabled: boolean }) {
  const tier = getTier(rating);
  const look = TIER_LOOKS[tierIndex(rating)];
  const rgb = look.rgb.map((c) => Math.round(c * 255)).join(",");
  const on = enabled && look.coat > 0;
  const top = tier === "SSS";
  const cardShadow = on
    ? [
        `inset 0 0 0 1.5px rgba(${rgb},${0.78 * look.coat})`,
        `inset 0 0 ${top ? 24 : 16}px rgba(${rgb},${0.46 * look.coat})`,
        `inset 0 1px 0 rgba(255,255,255,${0.12 + 0.1 * look.coat})`,
        top ? `0 0 26px rgba(${rgb},0.3)` : "",
      ]
        .filter(Boolean)
        .join(",")
    : "inset 0 0 0 1px rgba(255,255,255,0.1), inset 0 1px 0 rgba(255,255,255,0.1)";
  const halo = on
    ? `0 0 ${look.blur[0] * 2}px rgba(${rgb},${Math.min(look.glow[0], 1)})` +
      (look.glow[1] > 0.2 ? `, 0 0 ${look.blur[1] * 2}px rgba(${rgb},${Math.min(look.glow[1] / 2, 1)})` : "")
    : "none";
  return (
    <div className="flex flex-col items-center gap-2.5">
      <div className="relative h-[7.5rem] w-20 overflow-hidden rounded-[0.8rem]" style={{ boxShadow: cardShadow }}>
        <PosterPlaceholder icon={icon} className="h-full w-full !rounded-none" />
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background: on
              ? `radial-gradient(120% 70% at 18% 0%, rgba(255,255,255,0.16), transparent 60%), linear-gradient(to top, rgba(${rgb},${0.28 * look.coat}), transparent 45%)`
              : "radial-gradient(120% 70% at 18% 0%, rgba(255,255,255,0.1), transparent 60%)",
          }}
        />
      </div>
      <span
        className="text-[0.85rem] font-black tracking-wider text-white/90"
        style={{ textShadow: halo, color: on ? `rgb(${rgb.split(",").map((c) => Math.round(+c * 0.35 + 165)).join(",")})` : undefined }}
      >
        {tier}
      </span>
    </div>
  );
}

/* ── Expandable rules ── */
function ExpandableRules({
  children,
  viewLabel,
  hideLabel,
}: {
  children: React.ReactNode;
  viewLabel: string;
  hideLabel: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="pt-1">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="flex cursor-pointer items-center gap-1 text-[0.84rem] text-[var(--lq-text-2)] transition-colors hover:text-foreground"
      >
        <ChevronDown className={`h-3.5 w-3.5 transition-transform ${open ? "rotate-0" : "-rotate-90"}`} />
        {open ? hideLabel : viewLabel}
      </button>
      {open && <div className="mt-2.5 rounded-[1rem] bg-white/[0.04] px-4 py-3">{children}</div>}
    </div>
  );
}

function RuleList({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <>
      <p className="mb-2 text-[0.84rem] font-medium text-foreground">{title}</p>
      <div className="grid grid-cols-2 gap-x-10 gap-y-1">{children}</div>
    </>
  );
}

function PreviewStrip({ children, gap = "gap-8" }: { children: React.ReactNode; gap?: string }) {
  return <div className={`flex items-center justify-center py-2 ${gap}`}>{children}</div>;
}

function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return <Switch checked={checked} onCheckedChange={onChange} aria-label={label} />;
}

function ResolutionRules({ t }: { t: ReturnType<typeof useTranslations> }) {
  return (
    <RuleList title={t("resolutionRulesTitle")}>
      {RESOLUTION_RULES.map(({ min, unit, label }) => (
        <div key={label} className="flex items-center justify-between text-[0.84rem] text-[var(--lq-text-2)]">
          <span>
            {min > 0 ? `${unit === "width" ? t("width") : t("height")} ≥ ${min}px` : `${t("height")} < 360px`}
          </span>
          <span className="font-mono font-semibold text-foreground">{label}</span>
        </div>
      ))}
    </RuleList>
  );
}

/* ── Main page ── */
export default function CardBadgesPage() {
  const t = useTranslations("cardBadges");
  const tCommon = useTranslations("common");
  const queryClient = useQueryClient();
  const domain = useCurrentDomain();

  const { data: prefs } = useQuery<UserPreferences>({
    queryKey: ["userPreferences"],
    queryFn: () =>
      fetch("/api/settings/personal-metadata").then((r) => r.json()),
  });

  const [showMovieBadge, setShowMovieBadge] = useState(true);
  const [showResolutionBadge, setShowResolutionBadge] = useState(true);
  const [showPersonBadge, setShowPersonBadge] = useState(true);
  const [showPersonRatingBadge, setShowPersonRatingBadge] = useState(true);
  const [showTvBadge, setShowTvBadge] = useState(true);
  const [showTvResolutionBadge, setShowTvResolutionBadge] = useState(true);
  const [showTierEffects, setShowTierEffects] = useState(true);
  const [saving, setSaving] = useState(false);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const toast = useSettingsToast();
  const showToast = toast.show;

  useEffect(() => {
    if (prefs) {
      setShowMovieBadge(prefs.showMovieRatingBadge);
      setShowResolutionBadge(prefs.showResolutionBadge);
      setShowPersonBadge(prefs.showPersonTierBadge);
      setShowPersonRatingBadge(prefs.showPersonRatingBadge);
      setShowTvBadge(prefs.showTvShowRatingBadge);
      setShowTvResolutionBadge(prefs.showTvResolutionBadge);
      setShowTierEffects(prefs.showTierEffects !== false);
    }
  }, [prefs]);

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await fetch("/api/settings/personal-metadata", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          showMovieRatingBadge: showMovieBadge,
          showResolutionBadge: showResolutionBadge,
          showPersonTierBadge: showPersonBadge,
          showPersonRatingBadge: showPersonRatingBadge,
          showTvShowRatingBadge: showTvBadge,
          showTvResolutionBadge: showTvResolutionBadge,
          showTierEffects: showTierEffects,
        }),
      });
      if (res.ok) {
        showToast(t("saved"), true);
        queryClient.invalidateQueries({ queryKey: ["userPreferences"] });
      } else {
        showToast(t("failedToSave"), false);
      }
    } catch {
      showToast(t("failedToSave"), false);
    } finally {
      setSaving(false);
    }
  };

  // Reset to defaults — every badge / effect toggle on this page defaults to on.
  const handleResetDefaults = async () => {
    setResetConfirmOpen(false);
    setSaving(true);
    try {
      const res = await fetch("/api/settings/personal-metadata", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          showMovieRatingBadge: true,
          showResolutionBadge: true,
          showPersonTierBadge: true,
          showPersonRatingBadge: true,
          showTvShowRatingBadge: true,
          showTvResolutionBadge: true,
          showTierEffects: true,
        }),
      });
      if (res.ok) {
        setShowMovieBadge(true);
        setShowResolutionBadge(true);
        setShowPersonBadge(true);
        setShowPersonRatingBadge(true);
        setShowTvBadge(true);
        setShowTvResolutionBadge(true);
        setShowTierEffects(true);
        showToast(t("saved"), true);
        queryClient.invalidateQueries({ queryKey: ["userPreferences"] });
      } else {
        showToast(t("failedToSave"), false);
      }
    } catch {
      showToast(t("failedToSave"), false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <LiquidPage title={t("title")} width="text" actions={<ResetButton onClick={() => setResetConfirmOpen(true)} />}>
      {domain !== "tv" && (
        <>
          <LiquidSection title={t("movieCardBadges")}>
            <PreviewStrip>
              <MovieCardPreview showResolution={showResolutionBadge} showRating={showMovieBadge} resolutionLabel="4K" ratingValue={9.5} />
              <MovieCardPreview showResolution={showResolutionBadge} showRating={showMovieBadge} resolutionLabel="FHD" ratingValue={8.5} />
            </PreviewStrip>
            <Rows>
              <Row title={t("showMovieRatingBadge")} desc={t("showMovieRatingBadgeDesc")}>
                <Toggle checked={showMovieBadge} onChange={setShowMovieBadge} label={t("showMovieRatingBadge")} />
              </Row>
              <div className="py-3.5 last:pb-0">
                <Row title={t("showResolutionBadge")} desc={t("showResolutionBadgeDesc")} className="!py-0">
                  <Toggle checked={showResolutionBadge} onChange={setShowResolutionBadge} label={t("showResolutionBadge")} />
                </Row>
                <ExpandableRules viewLabel={t("viewRules")} hideLabel={t("hideRules")}>
                  <ResolutionRules t={t} />
                </ExpandableRules>
              </div>
            </Rows>
          </LiquidSection>

          <LiquidSection title={t("personCardBadges")}>
            <PreviewStrip>
              <PersonCardPreview showTier={showPersonBadge} showRating={showPersonRatingBadge} rating={9.5} />
              <PersonCardPreview showTier={showPersonBadge} showRating={showPersonRatingBadge} rating={8.5} />
            </PreviewStrip>
            <Rows>
              <Row title={t("showPersonRatingBadge")} desc={t("showPersonRatingBadgeDesc")}>
                <Toggle checked={showPersonRatingBadge} onChange={setShowPersonRatingBadge} label={t("showPersonRatingBadge")} />
              </Row>
              <div className="py-3.5 last:pb-0">
                <Row title={t("showPersonTierBadge")} desc={t("showPersonTierBadgeDesc")} className="!py-0">
                  <Toggle checked={showPersonBadge} onChange={setShowPersonBadge} label={t("showPersonTierBadge")} />
                </Row>
                <ExpandableRules viewLabel={t("viewRules")} hideLabel={t("hideRules")}>
                  <RuleList title={t("tierRulesTitle")}>
                    {TIER_RULES.map(({ minRating, tier }) => (
                      <div key={tier} className="flex items-center justify-between text-[0.84rem] text-[var(--lq-text-2)]">
                        <span>{minRating > 0 ? `≥ ${minRating.toFixed(1)}` : "< 5.0"}</span>
                        <span className={`font-mono font-black tracking-wider ${getTierColor(tier)}`}>{tier}</span>
                      </div>
                    ))}
                  </RuleList>
                </ExpandableRules>
              </div>
            </Rows>
          </LiquidSection>
        </>
      )}

      {/* TV domain: show badges only. TV shows carry no single resolution (multi-episode), so the
          resolution toggle only takes effect where a caller supplies dimensions. */}
      {domain === "tv" && (
        <LiquidSection title={t("tvShowCardBadges")}>
          <PreviewStrip>
            <MovieCardPreview showResolution={showTvResolutionBadge} showRating={showTvBadge} resolutionLabel="4K" ratingValue={9.5} />
            <MovieCardPreview showResolution={showTvResolutionBadge} showRating={showTvBadge} resolutionLabel="FHD" ratingValue={8.5} />
          </PreviewStrip>
          <Rows>
            <Row title={t("showTvShowRatingBadge")} desc={t("showTvShowRatingBadgeDesc")}>
              <Toggle checked={showTvBadge} onChange={setShowTvBadge} label={t("showTvShowRatingBadge")} />
            </Row>
            <div className="py-3.5 last:pb-0">
              <Row title={t("showTvResolutionBadge")} desc={t("showTvResolutionBadgeDesc")} className="!py-0">
                <Toggle checked={showTvResolutionBadge} onChange={setShowTvResolutionBadge} label={t("showTvResolutionBadge")} />
              </Row>
              <ExpandableRules viewLabel={t("viewRules")} hideLabel={t("hideRules")}>
                <ResolutionRules t={t} />
              </ExpandableRules>
            </div>
          </Rows>
        </LiquidSection>
      )}

      <LiquidSection title={t("tierEffects")}>
        <PreviewStrip gap="gap-7">
          {COAT_PREVIEWS.map((p) => (
            <CoatPreview key={p.rating} {...p} enabled={showTierEffects} />
          ))}
        </PreviewStrip>
        <Row title={t("showTierEffects")} desc={t("showTierEffectsDesc")}>
          <Toggle checked={showTierEffects} onChange={setShowTierEffects} label={t("showTierEffects")} />
        </Row>
      </LiquidSection>

      <SaveRow>
        <Button onClick={handleSave} disabled={saving}>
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
