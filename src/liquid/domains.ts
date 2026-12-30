// Which media domains the stage knows, and where each kind of thing lives.
// Adding a domain starts here; nothing below `src/liquid` should spell out
// "/movies" or "/api/people" to find out what it is looking at.

export type DomainId = "cinema" | "tv" | "music";

/** Things with a picture and a page of their own. */
export type StageKind = "movie" | "person" | "show" | "tvPerson" | "album" | "artist";

interface DomainDef {
  /** Its home page: the libraries, or the wall when there is only one. */
  home: string;
  /** Routes that show the wall. */
  walls: readonly string[];
  /** `media_libraries.type`. Libraries of other types are none of its business. */
  library: "movie" | "tvshow" | "music";
  /** Its pictures are square; everywhere else they are posters, 2:3. One wall never mixes the two. */
  square?: boolean;
}

export const DOMAINS: Record<DomainId, DomainDef> = {
  cinema: { home: "/", walls: ["/", "/movies"], library: "movie" },
  tv: { home: "/tv", walls: ["/tv", "/tv/browse"], library: "tvshow" },
  music: { home: "/music", walls: ["/music"], library: "music", square: true },
};

interface KindDef {
  domain: DomainId;
  /** `${page}/${id}` */
  page: string;
  /** `${api}/${id}`, `${api}/${id}/user-data`, and the list. */
  api: string;
  /** First part of the query key of every list of them, and of a single one. */
  list: string;
  one: string;
  /** On its page the picture stays whole, as a sleeve, instead of growing into the background. */
  sleeve?: boolean;
}

export const KINDS: Record<StageKind, KindDef> = {
  movie: { domain: "cinema", page: "/movies", api: "/api/movies", list: "movies", one: "movie" },
  person: { domain: "cinema", page: "/people", api: "/api/people", list: "people", one: "person" },
  show: { domain: "tv", page: "/tv", api: "/api/tv", list: "tv-shows", one: "tv-show" },
  // never the people of films: other tables, other ids
  tvPerson: { domain: "tv", page: "/tv/people", api: "/api/tv/people", list: "tv-people", one: "tv-person" },
  album: { domain: "music", page: "/music/albums", api: "/api/music/albums", list: "music-albums", one: "music-album", sleeve: true },
  artist: { domain: "music", page: "/music/artists", api: "/api/music/artists", list: "music-artists", one: "music-artist" },
};

/** Pages that sit where an id would be. */
const NOT_AN_ID = new Set(["/movies/recommend", "/tv/browse", "/tv/people", "/tv/episodes"]);

const domainIds = Object.keys(DOMAINS) as DomainId[];
const kinds = Object.keys(KINDS) as StageKind[];

const kindOfPath = (path: string): StageKind | null =>
  NOT_AN_ID.has(path) ? null : (kinds.find((k) => path.slice(0, path.lastIndexOf("/")) === KINDS[k].page && !path.endsWith("/")) ?? null);

/** Domain whose wall is shown at this path, or null. */
export const wallDomain = (path: string): DomainId | null => domainIds.find((d) => DOMAINS[d].walls.includes(path)) ?? null;

/** Domain of a wall or a detail page, or null where the stage has nothing to do. */
export const stageDomain = (path: string): DomainId | null => {
  const kind = kindOfPath(path);
  return kind ? KINDS[kind].domain : wallDomain(path);
};

export const isWallPath = (path: string) => wallDomain(path) !== null;
export const isScenePath = (path: string) => kindOfPath(path) !== null;
export const sceneHref = (s: { kind: StageKind; id: string }) => `${KINDS[s.kind].page}/${s.id}`;
