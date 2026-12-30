// Which look a route gets. Areas leave this list once they are rebuilt; empty = liquid everywhere.
export type UiMode = "liquid" | "classic";

const CLASSIC_AREAS = ["photos", "music"];

const source = `^/(${CLASSIC_AREAS.join("|")})(/|$)`;
const CLASSIC = CLASSIC_AREAS.length ? new RegExp(source) : null;

export const uiModeFor = (pathname: string): UiMode => (CLASSIC?.test(pathname) ? "classic" : "liquid");

/**
 * Runs in <head> before first paint.
 * data-no-lens: only Chromium renders SVG filters in backdrop-filter. Safari and
 * Firefox parse them, so @supports can't tell; they get plain frosted glass.
 */
export const UI_MODE_SCRIPT = `(function(d){d.ui=${CLASSIC ? `new RegExp(${JSON.stringify(source)}).test(location.pathname)?"classic":` : ""}"liquid";if(!/Chrom(e|ium)\\//.test(navigator.userAgent)||matchMedia("(prefers-reduced-transparency: reduce)").matches)d.noLens=""})(document.documentElement.dataset)`;
