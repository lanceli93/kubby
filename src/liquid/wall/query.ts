// What the wall shows, as a plain object read from and written to the URL.
// Shared by every domain with titles and people. Old /movies links keep working: genre, tag, studio, personId, libraryId,
// tab=favorites|actors|genres, genres, tags, years, sort, sortOrder, sortDimension.

export type WallTab = "all" | "continue" | "favorites" | "actors" | "songs";

/** `libraryId` when films of all libraries are asked for; empty = the shelf with the libraries. */
export const EVERY = "all";

export interface WallQuery {
  tab: WallTab;
  libraryId: string;
  personId: string;
  search: string;
  // films
  sort: string;
  order: "asc" | "desc";
  dimension: string;
  genres: string[];
  tags: string[];
  years: string[];
  studio: string;
  // people
  personSort: string;
  personOrder: "asc" | "desc";
  personDimension: string;
  types: string[];
  personTags: string[];
  tiers: string[];
  // music
  songSort: string;
  songOrder: "asc" | "desc";
}

const list = (s: string | null) => (s ? s.split(",").map((v) => v.trim()).filter(Boolean) : []);
const order = (s: string | null, fallback: "asc" | "desc") => (s === "asc" || s === "desc" ? s : fallback);

export function readQuery(p: URLSearchParams): WallQuery {
  const personId = p.get("personId") ?? "";
  const legacyFilter = p.get("genre") || p.get("tag") || p.get("studio");
  const t = p.get("tab");
  const tab: WallTab = personId || legacyFilter ? "all" : t === "favorites" || t === "actors" || t === "continue" || t === "songs" ? t : t === "people" || t === "artists" ? "actors" : "all";
  const personSort = p.get("psort") ?? "name";
  const songSort = p.get("ssort") ?? "title";
  return {
    tab,
    libraryId: p.get("libraryId") ?? "",
    personId,
    search: p.get("q") ?? "",
    sort: p.get("sort") ?? (personId ? "releaseDate" : "dateAdded"),
    order: order(p.get("sortOrder"), "desc"),
    dimension: p.get("sortDimension") ?? "",
    genres: list(p.get("genres") ?? p.get("genre")),
    tags: list(p.get("tags") ?? p.get("tag")),
    years: list(p.get("years")),
    studio: p.get("studio") ?? "",
    personSort,
    personOrder: order(p.get("porder"), personSort === "name" ? "asc" : "desc"),
    personDimension: p.get("pdim") ?? "",
    types: list(p.get("types")),
    personTags: list(p.get("ptags")),
    tiers: list(p.get("tier")),
    songSort,
    songOrder: order(p.get("sorder"), songSort === "title" ? "asc" : "desc"),
  };
}

/** `people`: what the tab with the people is called in the address. */
export function writeQuery(q: WallQuery, people = "actors"): string {
  const p = new URLSearchParams();
  const set = (k: string, v: string | string[], skip = "") => {
    const s = Array.isArray(v) ? v.join(",") : v;
    if (s && s !== skip) p.set(k, s);
  };
  set("tab", q.tab === "actors" ? people : q.tab, "all");
  set("libraryId", q.libraryId);
  set("personId", q.personId);
  set("q", q.search);
  set("sort", q.sort, q.personId ? "releaseDate" : "dateAdded");
  set("sortOrder", q.order, "desc");
  set("sortDimension", q.dimension);
  set("genres", q.genres);
  set("tags", q.tags);
  set("years", q.years);
  set("studio", q.studio);
  set("psort", q.personSort, "name");
  set("porder", q.personOrder, q.personSort === "name" ? "asc" : "desc");
  set("pdim", q.personDimension);
  set("types", q.types);
  set("ptags", q.personTags);
  set("tier", q.tiers);
  set("ssort", q.songSort, "title");
  set("sorder", q.songOrder, q.songSort === "title" ? "asc" : "desc");
  return p.toString();
}

/** The one library to look in, or "". */
export const libraryOf = (q: WallQuery) => (q.libraryId === EVERY ? "" : q.libraryId);

/** Nothing asked for yet: the home page shows the libraries. */
export const wantsShelf = (q: WallQuery) => q.tab === "all" && !q.libraryId && !q.personId && !q.search && !filterCount(q);

/** Parameters for the list of titles, e.g. /api/movies. */
export function movieParams(q: WallQuery): URLSearchParams {
  const p = new URLSearchParams();
  if (libraryOf(q)) p.set("libraryId", libraryOf(q));
  if (q.personId) p.set("personId", q.personId);
  if (q.search) {
    p.set("search", q.search);
    p.set("deep", "1"); // titles, plus everyone credited
  }
  p.set("sort", q.sort);
  p.set("sortOrder", q.order);
  if (q.dimension) p.set("sortDimension", q.dimension);
  if (q.genres.length) p.set("genres", q.genres.join(","));
  if (q.tags.length) p.set("tags", q.tags.join(","));
  if (q.years.length) p.set("years", q.years.join(","));
  if (q.studio) p.set("studio", q.studio);
  return p;
}

/** Parameters for the list of people, e.g. /api/people. */
export function peopleParams(q: WallQuery): URLSearchParams {
  const p = new URLSearchParams();
  if (libraryOf(q)) p.set("libraryId", libraryOf(q));
  if (q.search) p.set("search", q.search);
  p.set("sort", q.personSort);
  p.set("sortOrder", q.personOrder);
  if (q.personDimension) p.set("sortDimension", q.personDimension);
  if (q.types.length) p.set("types", q.types.join(","));
  if (q.personTags.length) p.set("tags", q.personTags.join(","));
  if (q.tiers.length) p.set("tier", q.tiers.join(","));
  return p;
}

export function filterCount(q: WallQuery): number {
  // the library is not a filter: it is chosen on the shelf or from the name on the wall
  if (q.tab === "continue" || q.tab === "favorites" || q.tab === "songs") return 0;
  return q.tab === "actors" ? q.types.length + q.personTags.length + q.tiers.length : q.genres.length + q.tags.length + q.years.length + (q.studio ? 1 : 0);
}

export function clearFilters(q: WallQuery): WallQuery {
  return q.tab === "actors"
    ? { ...q, types: [], personTags: [], tiers: [] }
    : { ...q, genres: [], tags: [], years: [], studio: "" };
}
