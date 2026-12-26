// What the liquid shell shows on each route.

export interface ShellRoute {
  /** Page paints to the very top (stage pages, players): no content offset. */
  bleed: boolean;
  /** The WebGL wall draws its own middle and right header controls. */
  wall: boolean;
  /** Video players and other immersive screens hide the shell. */
  bare: boolean;
  /** Where "back" goes when there is no history; null = show the brand. */
  back: string | null;
}

const MOVIE = /^\/movies\/[^/]+$/;
const PERSON = /^\/people\/[^/]+$/;
const PLAYER = /^\/movies\/[^/]+\/play$/;

export function shellRoute(pathname: string, personId: string | null): ShellRoute {
  const wall = pathname === "/" || pathname === "/movies";
  const recommend = pathname === "/movies/recommend";
  const detail = !recommend && (MOVIE.test(pathname) || PERSON.test(pathname));
  let back: string | null = null;
  if (pathname === "/movies" && personId) back = `/people/${personId}`;
  else if (
    detail ||
    recommend ||
    pathname === "/search" ||
    pathname === "/profile" ||
    pathname.startsWith("/preferences")
  )
    back = "/";
  return {
    bleed: wall || detail || recommend || PLAYER.test(pathname),
    wall,
    bare: PLAYER.test(pathname),
    back,
  };
}
