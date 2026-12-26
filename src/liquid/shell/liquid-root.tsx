"use client";

import { useLayoutEffect } from "react";
import { usePathname } from "next/navigation";
import { frostTable } from "./optics";
import { uiModeFor, type UiMode } from "./ui-mode";

const useIsoLayoutEffect = typeof window === "undefined" ? () => undefined : useLayoutEffect;

export function useUiMode(): UiMode {
  return uiModeFor(usePathname());
}

// Tone curves of the glass thicknesses (what bright and dark backgrounds
// turn into behind text). Constant, so they can be in the server HTML and the
// first paint already has the right colour.
const tone = (lift: [number, number, number], gain?: number, knee?: number) =>
  lift.map((l) => frostTable(l, gain, knee));
const TONES = [
  { id: "lg-frost", rgb: tone([0.0155, 0.0165, 0.0215]), sat: "1.5" },
  { id: "lg-clear", rgb: tone([0.0115, 0.012, 0.0155], 0.86, 1.1), sat: "1.2" },
  { id: "lg-panel", rgb: tone([0.0105, 0.011, 0.0145], 0.36, 5), sat: "1.5" },
  { id: "lg-solid", rgb: tone([0.0098, 0.0102, 0.0135], 0.12, 4), sat: "1.6" },
];

/** Keeps html[data-ui] on the current route and holds the shared filters. */
export function LiquidRoot() {
  const mode = useUiMode();
  // Same commit as the route's own content, so the swap never shows.
  useIsoLayoutEffect(() => {
    document.documentElement.dataset.ui = mode;
  }, [mode]);

  return (
    <svg aria-hidden="true" style={{ position: "absolute", width: 0, height: 0, overflow: "hidden" }}>
      {TONES.map((t) => (
        <filter key={t.id} id={t.id} colorInterpolationFilters="sRGB" x="0" y="0" width="1" height="1">
          <feColorMatrix type="saturate" values={t.sat} />
          <feComponentTransfer>
            <feFuncR type="table" tableValues={t.rgb[0]} />
            <feFuncG type="table" tableValues={t.rgb[1]} />
            <feFuncB type="table" tableValues={t.rgb[2]} />
          </feComponentTransfer>
        </filter>
      ))}
    </svg>
  );
}
