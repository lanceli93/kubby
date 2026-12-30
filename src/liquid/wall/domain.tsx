"use client";

import { createContext, useCallback, useContext } from "react";
import { useTranslations } from "next-intl";
import type { UserPreferences } from "@/hooks/use-user-preferences";
import type { DomainId } from "../domains";
import type { WallMovie } from "./items";

// Everything on the wall that differs between films and other titles with a
// poster and a cast. The wall itself only knows "titles" and "people".

type Prefs = Partial<UserPreferences> | undefined;

/** A choice in the sort menu; `label` is a key of the `movies` messages. */
interface Sort {
  value: string;
  label: string;
}

export interface WallDomain {
  id: DomainId;
  /** What the titles and the people on this wall are to the stage. */
  title: "movie";
  person: "person";
  /** Libraries with their newest posters. */
  shelf: string;
  /** Choices of the filter panel. */
  filters: string;
  peopleFilters: string;
  /** Half-watched titles. */
  watching: { key: readonly string[]; url: string; read: (raw: unknown) => WallMovie[] };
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
  dimensions: (p: Prefs) => { names: string[]; weights: Record<string, number> | undefined };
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
  watching: { key: ["movies", "continue-watching"], url: "/api/movies?filter=continue-watching", read: (raw) => raw as WallMovie[] },
  tonight: "/movies/recommend",
  sorts: {
    titles: [BASIC, [{ value: "rating", label: "rating" }, { value: "runtime", label: "runtime" }, { value: "resolution", label: "resolution" }, { value: "fileSize", label: "fileSize" }]],
    favorites: [...BASIC, { value: "rating", label: "rating" }, { value: "resolution", label: "resolution" }],
    ofPerson: [{ value: "ageAtRelease", label: "ageAtRelease" }],
    people: [[{ value: "name", label: "nameAZ" }, { value: "personalRating", label: "personalRating" }], [{ value: "movieCount", label: "movieCount" }, { value: "dateAdded", label: "dateAdded" }]],
  },
  dimensions: (p) => ({ names: p?.movieRatingDimensions ?? [], weights: p?.movieDimensionWeights }),
  words: "wall",
};

const Context = createContext<WallDomain>(CINEMA);
export const WallDomainProvider = Context.Provider;
export const useWallDomain = () => useContext(Context);

/** The `wall` messages, in the words of this domain where it has its own. */
export function useWallWords() {
  const base = useTranslations("wall");
  const own = useTranslations(useWallDomain().words);
  return useCallback((key: string, values?: Record<string, string | number>) => (own.has(key) ? own(key, values) : base(key, values)), [base, own]);
}
