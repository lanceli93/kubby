"use client";

import { createContext, useCallback, useContext, type ComponentType } from "react";
import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import { KINDS, type DomainId, type StageKind } from "../domains";
import { albumTitle, artistPerson } from "../music/entries";
import type { AlbumRow, ArtistRow } from "../music/types";
import type { PersonKind, TitleKind, WallMovie, WallPerson } from "./items";
import type { WallQuery, WallTab } from "./query";

// Everything on the wall that differs between films and other titles with a
// picture and people behind them. The wall itself only knows "titles" and "people".

/** A choice in the sort menu; `label` is a key of the `movies` messages, or of `sort` in the words of the domain. */
interface Sort {
  value: string;
  label: string;
}

/** A view of the wall that is not made of tiles. */
export interface WallTabProps {
  query: WallQuery;
  /** Height of the controls above it, px. */
  top: number;
  Notice: ComponentType<{ title: string; action?: string; onAction?: () => void }>;
}

export interface WallDomain {
  id: DomainId;
  /** What the titles and the people on this wall are to the stage. */
  title: TitleKind;
  person: PersonKind;
  /** The views, with the full key of their message. */
  tabs: readonly (readonly [WallTab, string])[];
  /** What the tab with the people is called in the address. */
  peopleTab?: string;
  Songs?: ComponentType<WallTabProps>;
  /** Next to the sorting. */
  Tool?: ComponentType<{ libraryId: string }>;
  /** Rows as this API sends them, in the words of the wall. */
  read?: { title: (row: never) => WallMovie; person: (row: never) => WallPerson };
  /** Libraries with their newest posters. */
  shelf: string;
  /** Several libraries: the home page starts with their boxes. */
  boxes: boolean;
  /** Choices of the filter panel. */
  filters: string | null;
  peopleFilters: string | null;
  /** The page with results from everywhere knows this domain. */
  searchPage: boolean;
  /** Half-watched titles, or the episodes that come next. The cache holds the answer as it is; `read` makes cards of it. */
  watching: {
    key: readonly string[];
    url: string;
    read: (raw: unknown) => WallMovie[];
    /** Takes a title out: what the entry in the menu says (key of the message), and what is written. */
    leave: { label: string; body: Record<string, unknown> };
  } | null;
  /** Page that picks something for tonight. */
  tonight: string | null;
  sorts: {
    /** Before and after the rating dimensions. */
    titles: readonly [readonly Sort[], readonly Sort[]];
    favorites: readonly Sort[];
    /** Only among the titles of one person. */
    ofPerson: readonly Sort[];
    people: readonly [readonly Sort[], readonly Sort[]];
    songs?: readonly Sort[];
  };
  /** Other lists and pages that show the same things. */
  also?: readonly string[];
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
  tabs: [["all", "wall.all"], ["continue", "wall.continue"], ["favorites", "home.favorites"], ["actors", "home.peopleTab"]],
  shelf: "/api/libraries/shelf",
  boxes: true,
  filters: "/api/filters",
  peopleFilters: "/api/people-filters",
  searchPage: true,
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
  tabs: [["all", "tvWall.all"], ["continue", "tvWall.continue"], ["favorites", "home.favorites"], ["actors", "home.peopleTab"]],
  shelf: "/api/tv/shelf",
  boxes: true,
  filters: "/api/tv/filters",
  peopleFilters: "/api/tv/people/filters",
  searchPage: true,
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

export const MUSIC: WallDomain = {
  id: "music",
  title: "album",
  person: "artist",
  tabs: [["all", "music.albums"], ["actors", "music.artists"], ["songs", "music.songs"]],
  peopleTab: "artists",
  Songs: dynamic(() => import("../music/songs").then((m) => m.Songs), { ssr: false }),
  Tool: dynamic(() => import("@/components/music/music-upload-button").then((m) => m.MusicUploadButton), { ssr: false }),
  read: { title: (r: AlbumRow) => albumTitle(r), person: (r: ArtistRow) => artistPerson(r) },
  shelf: "/api/music/shelf",
  boxes: false,
  filters: null,
  peopleFilters: null,
  searchPage: false,
  watching: null,
  tonight: null,
  sorts: {
    titles: [[{ value: "dateAdded", label: "dateAdded" }, { value: "title", label: "titleAZ" }, { value: "year", label: "year" }], []],
    favorites: [],
    ofPerson: [],
    people: [[{ value: "name", label: "nameAZ" }, { value: "albumCount", label: "albumCount" }, { value: "dateAdded", label: "dateAdded" }], []],
    songs: [{ value: "title", label: "titleAZ" }, { value: "dateAdded", label: "dateAdded" }, { value: "duration", label: "duration" }],
  },
  also: ["music-songs", "music-album", "music-artist"],
  words: "musicPages",
};

const WALLS: Record<DomainId, WallDomain> = { cinema: CINEMA, tv: TV, music: MUSIC };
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
