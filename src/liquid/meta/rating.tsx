"use client";

import { useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";
import { useTranslations } from "next-intl";
import { Minus, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { getTier, type Tier } from "@/lib/tier";
import { TIER_LOOKS } from "@/liquid/stage/tiers";
import "./meta.css";

const LADDER: Tier[] = ["E", "D", "C", "B", "A", "S", "SS", "SSS"];
/** Where the upper tiers begin; drawn as notches on the rail. */
const NOTCHES = [7, 8, 8.5, 9, 9.5];
const srgb = (c: number) => Math.round(255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055));
const round1 = (v: number) => Math.round(v * 10) / 10;
const clamp = (v: number) => Math.min(10, Math.max(0, round1(v)));

export interface TierTint {
  name: Tier | null;
  /** "r g b" for rgb(var / alpha). */
  rgb: string;
  /** Halo strength behind the letters. */
  near: number;
  far: number;
}

/** Colours of a rating, the same ones the wall and the detail title use. */
export function tierTint(rating: number | null | undefined): TierTint {
  if (!rating || rating <= 0) return { name: null, rgb: "200 201 214", near: 0, far: 0 };
  const name = getTier(rating);
  const look = TIER_LOOKS.find((l) => l.name === name);
  if (!look) return { name, rgb: "200 201 214", near: 0, far: 0 };
  return { name, rgb: look.rgb.map(srgb).join(" "), near: look.glow[0], far: look.glow[1] };
}

export function weightedRating(dimensions: string[], ratings: Record<string, number>, weights: Record<string, number> = {}): number | null {
  let sum = 0;
  let total = 0;
  for (const d of dimensions) {
    const v = ratings[d];
    if (!v || v <= 0) continue;
    const w = weights[d] ?? 1;
    sum += v * w;
    total += w;
  }
  return total > 0 ? round1(sum / total) : null;
}

/** Typed digits: "8" → 8, "85" or "8.5" → 8.5, "10" → 10. */
function parseTyped(s: string): number | null {
  if (s === "10") return 10;
  const m = /^(\d)\.?(\d)?$/.exec(s);
  return m ? Number(m[1]) + Number(m[2] ?? 0) / 10 : null;
}

function Slide({ value, label, onChange, onRow, big }: {
  value: number | null;
  label: string;
  onChange: (v: number | null) => void;
  /** Up / down arrows: move to the row above or below. */
  onRow?: (step: 1 | -1) => void;
  big?: boolean;
}) {
  const t = useTranslations("metaEdit");
  const grab = useRef<number | null>(null);
  const typed = useRef({ text: "", at: 0 });
  const [dragging, setDragging] = useState(false);
  const v = value ?? 0;
  const tint = tierTint(value);
  const put = (n: number) => onChange(clamp(n) || null);

  const at = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const r = box.height / 2;
    return ((e.clientX - box.left - r) / Math.max(box.width - 2 * r, 1)) * 10;
  };
  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const box = e.currentTarget.getBoundingClientRect();
    const p = at(e);
    // Taking hold of the bead must not move it.
    const onBead = Math.abs(p - v) * ((box.width - box.height) / 10) < box.height * 0.75;
    grab.current = onBead ? p - v : 0;
    if (!onBead) put(p);
    setDragging(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    if (grab.current !== null) put(at(e) - grab.current);
  };
  const up = () => {
    grab.current = null;
    setDragging(false);
  };
  const key = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const step = e.shiftKey ? 0.5 : 0.1;
    let next: number | undefined;
    if (e.key === "ArrowRight") next = v + step;
    else if (e.key === "ArrowLeft") next = v - step;
    else if (e.key === "PageUp") next = v + 1;
    else if (e.key === "PageDown") next = v - 1;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = 10;
    else if (e.key === "Delete" || e.key === "Backspace") next = 0;
    else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      if (onRow) onRow(e.key === "ArrowUp" ? -1 : 1);
      else next = v + (e.key === "ArrowUp" ? step : -step);
    } else if (/^[\d.]$/.test(e.key)) {
      const now = e.timeStamp;
      const s = (now - typed.current.at < 900 ? typed.current.text : "") + e.key;
      const n = parseTyped(s) ?? parseTyped(e.key);
      typed.current = { text: parseTyped(s) === null ? e.key : s, at: now };
      if (n !== null) next = n;
    } else return;
    e.preventDefault();
    if (next !== undefined) put(next);
  };

  return (
    <div className="mt-slide-line" data-big={big || undefined}>
      <div
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={10}
        aria-valuenow={v}
        aria-valuetext={value ? `${value.toFixed(1)} ${tint.name}` : t("unrated")}
        className="mt-slide"
        data-empty={!value || undefined}
        data-drag={dragging || undefined}
        style={{ "--v": v / 10, "--tier": tint.rgb } as CSSProperties}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onKeyDown={key}
      >
        <span className="mt-slide-fill" />
        <span className="mt-slide-rail">
          {NOTCHES.map((n) => (
            <i key={n} style={{ left: `${n * 10}%` }} data-past={v >= n || undefined} />
          ))}
          <b className="mt-slide-bead" />
        </span>
      </div>
      <button type="button" tabIndex={-1} className="mt-step" aria-label={t("minus")} onClick={() => put(v - 0.1)}>
        <Minus />
      </button>
      <span className="mt-slide-value" data-empty={!value || undefined}>
        {value ? value.toFixed(1) : "–"}
      </span>
      <button type="button" tabIndex={-1} className="mt-step" aria-label={t("plus")} onClick={() => put(v + 0.1)}>
        <Plus />
      </button>
    </div>
  );
}

export interface RatingDraft {
  /** Used when no dimensions are configured. */
  single: number | null;
  dims: Record<string, number>;
}

/** Overall score with its tier, and one slider per dimension. */
export function RatingPad({ value, onChange, dimensions, weights, fallback }: {
  value: RatingDraft;
  onChange: (v: RatingDraft) => void;
  dimensions: string[];
  weights?: Record<string, number>;
  /** Score from before dimensions existed; shown until one is rated. */
  fallback?: number | null;
}) {
  const t = useTranslations("metaEdit");
  const rows = useRef<HTMLDivElement>(null);
  const many = dimensions.length > 0;
  const total = many ? (weightedRating(dimensions, value.dims, weights) ?? fallback ?? null) : value.single;
  const tint = tierTint(total);
  const text = total ? total.toFixed(1) : "–";

  const go = (from: number, step: number) =>
    rows.current?.querySelectorAll<HTMLElement>("[role=slider]")[from + step]?.focus();

  return (
    <div className="mt-rate" style={{ "--tier": tint.rgb, "--near": tint.near, "--far": tint.far } as CSSProperties} data-tier={tint.name ?? undefined}>
      <div className="mt-rate-head">
        <span className="mt-score" data-text={text} data-empty={!total || undefined} aria-live="polite">
          {text}
        </span>
        <span className="mt-ladder" aria-label={tint.name ?? t("unrated")}>
          {LADDER.map((l) => (
            <span key={l} data-on={l === tint.name || undefined} data-text={l}>
              {l}
            </span>
          ))}
        </span>
      </div>
      <div ref={rows} className="mt-rate-rows" data-many={many || undefined}>
        {many ? (
          dimensions.map((d, i) => (
            <div key={d} className="mt-rate-row">
              <span className="mt-rate-name" title={d}>
                {d}
                {(weights?.[d] ?? 1) !== 1 && <em>×{weights?.[d]}</em>}
              </span>
              <Slide
                label={d}
                value={value.dims[d] || null}
                onRow={(s) => go(i, s)}
                onChange={(n) => {
                  const dims = { ...value.dims };
                  if (n) dims[d] = n;
                  else delete dims[d];
                  onChange({ ...value, dims });
                }}
              />
            </div>
          ))
        ) : (
          <Slide big label={t("myRating")} value={value.single} onChange={(single) => onChange({ ...value, single })} />
        )}
      </div>
    </div>
  );
}

export interface RatingDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  value: number | null;
  onSave: (rating: number | null, dimensionRatings?: Record<string, number> | null) => void;
  dimensions?: string[];
  dimensionRatings?: Record<string, number> | null;
  dimensionWeights?: Record<string, number>;
}

/** Only the configured dimensions; ratings of removed ones are dropped on save. */
export function pickDims(dimensions: string[], ratings: Record<string, number> | null | undefined): Record<string, number> {
  const out: Record<string, number> = {};
  for (const d of dimensions) if (ratings?.[d]) out[d] = ratings[d];
  return out;
}

export function LiquidRatingDialog(props: RatingDialogProps) {
  const t = useTranslations("metaEdit");
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent
        aria-describedby={undefined}
        className={cn("gap-0 p-0", props.dimensions?.length ? "sm:max-w-[36rem]" : "sm:max-w-[31rem]")}
        onKeyDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          (e.currentTarget as HTMLElement).querySelector<HTMLElement>("[role=slider]")?.focus({ preventScroll: true });
        }}
      >
        <DialogTitle className="px-6 pt-5">{t("myRating")}</DialogTitle>
        <RatingForm {...props} />
      </DialogContent>
    </Dialog>
  );
}

function RatingForm({ onOpenChange, value, onSave, dimensions = [], dimensionRatings, dimensionWeights }: RatingDialogProps) {
  const t = useTranslations("metaEdit");
  const tc = useTranslations("common");
  const [start] = useState<RatingDraft>(() => ({ single: value || null, dims: pickDims(dimensions, dimensionRatings) }));
  const [draft, setDraft] = useState(start);
  const many = dimensions.length > 0;
  const rated = !!value || Object.keys(start.dims).length > 0;

  const save = () => {
    // Untouched: an old overall score must survive opening the dialog.
    if (draft !== start) {
      if (many) onSave(weightedRating(dimensions, draft.dims, dimensionWeights), draft.dims);
      else onSave(draft.single);
    }
    onOpenChange(false);
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" && (e.target as HTMLElement).role === "slider") {
          e.preventDefault();
          save();
        }
      }}
    >
      <div className="px-6 pb-2 pt-3">
        <RatingPad value={draft} onChange={setDraft} dimensions={dimensions} weights={dimensionWeights} fallback={draft === start ? value : null} />
      </div>
      <div className="flex items-center gap-2 px-4 pb-4 pt-3">
        {rated && (
          <Button
            type="button"
            variant="ghost"
            className="text-[var(--lq-text-2)]"
            onClick={() => {
              onSave(null, many ? null : undefined);
              onOpenChange(false);
            }}
          >
            {t("clearRating")}
          </Button>
        )}
        <span className="flex-1" />
        <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
          {tc("cancel")}
        </Button>
        <Button type="submit" className="min-w-20">
          {tc("save")}
        </Button>
      </div>
    </form>
  );
}
