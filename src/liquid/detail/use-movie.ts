"use client";

import { list, useTitle } from "./use-title";
import type { Movie } from "./types";

/** Same shape whether it comes from the film's own API or from a row of some list. */
const normalise = (raw: Partial<Movie> & { id: string; title: string }): Movie => ({
  ...raw,
  genres: list(raw.genres), studios: list(raw.studios), tags: list(raw.tags),
  discs: raw.discs ?? [], cast: raw.cast ?? [], directors: raw.directors ?? [], allPeople: raw.allPeople ?? [],
  userData: raw.userData ?? null,
});

export const useMovie = (id: string) => useTitle<Movie>("movie", id, normalise);
