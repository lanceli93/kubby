"use client";

import { useTranslations } from "next-intl";
import { RatingPad, type RatingDraft } from "./rating";

/** The rating section of both editors. */
export function Personal({ draft, saved, onChange, dimensions, weights, touched }: {
  draft: RatingDraft;
  saved?: number | null;
  onChange: (v: RatingDraft) => void;
  dimensions: string[];
  weights?: Record<string, number>;
  touched: boolean;
}) {
  const te = useTranslations("metaEdit");
  const rated = dimensions.length ? Object.keys(draft.dims).length > 0 || (!touched && !!saved) : !!draft.single;
  return (
    <div className="mt-personal">
      <RatingPad value={draft} onChange={onChange} dimensions={dimensions} weights={weights} fallback={touched ? null : saved} />
      <div className="mt-personal-foot">
        <span>{te("onlyYou")}</span>
        {rated && (
          <button type="button" className="focus-ring" onClick={() => onChange({ single: null, dims: {} })}>
            {te("clearRating")}
          </button>
        )}
      </div>
    </div>
  );
}
