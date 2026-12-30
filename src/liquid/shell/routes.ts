// What the liquid shell shows on each route.
import { isScenePath, isWallPath } from "../domains";

export interface ShellRoute {
  /** Page paints to the very top (stage pages, players): no content offset. */
  bleed: boolean;
  /** The page draws its own middle and right header controls. */
  wall: boolean;
  /** Video players and other immersive screens hide the shell. */
  bare: boolean;
  /** Where "back" goes when there is no history; null = show the brand. */
  back: string | null;
}

const AREAS = ["tv", "photos", "music"];
/** Home of the media area a page belongs to; films for everything neutral. */
export const areaHome = (pathname: string) => {
  const area = pathname.split("/")[1];
  return AREAS.includes(area) ? `/${area}` : "/";
};

const BARE = /^\/(movies\/[^/]+\/play|tv\/episodes\/[^/]+\/play|photos\/view\/[^/]+)$/;
/** Pages of the photos and music areas that lie below its home. */
const BELOW = /^\/(photos\/album|music\/albums|music\/artists)\/[^/]+$/;
/** Homes without the stage that still bring their own header controls. */
const OWN_BAR = new Set(["/photos", "/music"]);

export function shellRoute(pathname: string, personId: string | null): ShellRoute {
  const wall = isWallPath(pathname) || OWN_BAR.has(pathname);
  const recommend = pathname === "/movies/recommend";
  const detail = isScenePath(pathname);
  const home = areaHome(pathname);
  let back: string | null = null;
  if (wall && personId) back = `${home === "/" ? "/people" : `${home}/people`}/${personId}`;
  else if (detail || recommend || BELOW.test(pathname) || pathname === "/search" || pathname === "/profile" || pathname.startsWith("/preferences")) back = home;
  return { bleed: isWallPath(pathname) || detail || recommend || BARE.test(pathname), wall, bare: BARE.test(pathname), back };
}
