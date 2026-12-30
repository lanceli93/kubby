"use client";

import { createContext, useCallback, useContext } from "react";
import { useTranslations } from "next-intl";
import { KINDS, type DomainId, type StageKind } from "../domains";
import type { PersonKind, TitleKind, WallMovie } from "./items";

// Everything on the wall that differs between films and other titles with a
// poster and a cast. The wall itself only knows "titles" and "people".

/** A choice in the sort menu; `label` is a key of the `movies` messages, or of `sort` in the words of the domain. */
interface Sort {
  value: string;
  label: string;
}

export interface WallDomain {
  id: DomainId;
  /** What the titles and the people on this wall are to the stage. */
  title: TitleKind;
  person: PersonKind;
  /** Libraries with their newest posters. */
  shelf: string;
  /** Choices of the filter panel. */
  filters: string;
  peopleFilters: string;
  /** Half-watched titles, or the episodes that come next. The cache holds the answer as it is; `read` makes cards of it. */
  watching: {
    key: readonly string[];
    url: string;
    read: (raw: unknown) => WallMovie[];
    /** Takes a title out: what the entry in the menu says (key of the message), and what is written. */
    leave: { label: string; body: Record<string, unknown> };
  };
  /** Page that picks something for tonight. */
  tonight: string | null;
  sorts: {
    /** Before and after the rating dimensions. */
    titles: readonly [readonly Sort[], readonly Sort[]];
    favorites: readonly Sort[];
    /** Only among the titles of one person. */
    ofPerson: readonly Sort[];
    people: readonly [readonly Sort[], readonly Sort[]];
  };
  /** Messages that replace those of `wall`. */
  words: string;
}

const BASIC: readonly Sort[] = [
  { value: "dateAdded", label: "dateAdded" },
  { value: "releaseDate", label: "releaseDate" },
  { value: "title", label: "titleAZ" },
  { value: "personalRating", label: "personalRating" },
];

export const CINEMA: WallDomain = {
  id: "cinema",
  title: "movie",
  person: "person",
  shelf: "/api/libraries/shelf",
  filters: "/api/filters",
  peopleFilters: "/api/people-filters",
  watching: {
    key: ["movies", "continue-watching"], url: "/api/movies?filter=continue-watching", read: (raw) => raw as WallMovie[],
    leave: { label: "movies.removeFromContinueWatching", body: { playbackPositionSeconds: 0, currentDisc: 1 } },
  },
  tonight: "/movies/recommend",
  sorts: {
    titles: [BASIC, [{ value: "rating", label: "rating" }, { value: "runtime", label: "runtime" }, { value: "resolution", label: "resolution" }, { value: "fileSize", label: "fileSize" }]],
    favorites: [...BASIC, { value: "rating", label: "rating" }, { value: "resolution", label: "resolution" }],
    ofPerson: [{ value: "ageAtRelease", label: "ageAtRelease" }],
    people: [[{ value: "name", label: "nameAZ" }, { value: "personalRating", label: "personalRating" }], [{ value: "movieCount", label: "movieCount" }, { value: "dateAdded", label: "dateAdded" }]],
  },
  words: "wall",
};

interface NextUp {
  showId: string;
  showTitle: string;
  showPosterPath: string | null;
  posterBlur: string | null;
  fanartPath: string | null;
  isFavorite: boolean;
  personalRating: number | null;
  episodeId: string;
  seasonNumber: number;
  episodeNumber: number;
  episodeTitle: string | null;
  stillPath: string | null;
  playbackPositionSeconds: number;
  runtimeSeconds: number;
  progress: number;
}

export const TV: WallDomain = {
  id: "tv",
  title: "show",
  person: "tvPerson",
  shelf: "/api/tv/shelf",
  filters: "/api/tv/filters",
  peopleFilters: "/api/tv/people/filters",
  watching: {
    key: ["tv-next-up"],
    url: "/api/tv?filter=next-up",
    read: (raw) => (raw as NextUp[]).map((r) => ({
      id: r.showId, title: r.showTitle, posterPath: r.showPosterPath, posterBlur: r.posterBlur, fanartPath: r.fanartPath, isFavorite: r.isFavorite, personalRating: r.personalRating,
      episode: { id: r.episodeId, season: r.seasonNumber, number: r.episodeNumber, title: r.episodeTitle, still: r.stillPath },
      playbackPositionSeconds: r.playbackPositionSeconds, runtimeSeconds: r.runtimeSeconds, progress: r.progress, fresh: !r.playbackPositionSeconds,
    })),
    leave: { label: "tvWall.leaveNextUp", body: { leaveNextUp: true } },
  },
  tonight: null,
  sorts: {
    titles: [BASIC, [{ value: "rating", label: "rating" }, { value: "episodeCount", label: "episodeCount" }]],
    favorites: [...BASIC, { value: "rating", label: "rating" }, { value: "episodeCount", label: "episodeCount" }],
    ofPerson: [{ value: "ageAtRelease", label: "ageAtRelease" }],
    people: [[{ value: "name", label: "nameAZ" }, { value: "personalRating", label: "personalRating" }], [{ value: "showCount", label: "showCount" }, { value: "dateAdded", label: "dateAdded" }]],
  },
  words: "tvWall",
};

const WALLS: Record<DomainId, WallDomain> = { cinema: CINEMA, tv: TV };
/** The wall a kind of thing belongs on; also right where there is no wall around. */
export const wallOf = (kind: StageKind) => WALLS[KINDS[kind].domain];

const Context = createContext<WallDomain>(CINEMA);
export const WallDomainProvider = Context.Provider;
export const useWallDomain = () => useContext(Context);

/** The `wall` messages, in the words of this domain where it has its own. */
export function useWallWords(domain?: WallDomain) {
  const around = useWallDomain();
  const base = useTranslations("wall");
  const own = useTranslations((domain ?? around).words);
  return useCallback((key: string, values?: Record<string, string | number>) => (own.has(key) ? own(key, values) : base(key, values)), [base, own]);
}
