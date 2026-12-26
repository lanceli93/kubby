// Which look a route gets: photos, music and TV keep the classic UI.
export type UiMode = "liquid" | "classic";

const CLASSIC = /^\/(photos|music|tv)(\/|$)/;

export const uiModeFor = (pathname: string): UiMode =>
  CLASSIC.test(pathname) ? "classic" : "liquid";

/**
 * Runs in <head> before first paint; keep the pattern in sync with uiModeFor.
 * data-no-lens: only Chromium renders SVG filters in backdrop-filter. Safari and
 * Firefox parse them, so @supports can't tell; they get plain frosted glass.
 */
export const UI_MODE_SCRIPT = `(function(d){d.ui=/^\\/(photos|music|tv)(\\/|$)/.test(location.pathname)?"classic":"liquid";if(!/Chrom(e|ium)\\//.test(navigator.userAgent)||matchMedia("(prefers-reduced-transparency: reduce)").matches)d.noLens=""})(document.documentElement.dataset)`;
