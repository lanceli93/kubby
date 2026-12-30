"use client";

import { list, useTitle } from "../detail/use-title";
import type { Show } from "./types";

/** Same shape whether it comes from the show's own API or from a row of some list. */
const normalise = (raw: Partial<Show> & { id: string; title: string }): Show => ({
  ...raw,
  genres: list(raw.genres), studios: list(raw.studios), tags: list(raw.tags), country: Array.isArray(raw.country) ? raw.country : [],
  seasons: raw.seasons ?? [], cast: raw.cast ?? [], directors: raw.directors ?? [], allPeople: raw.allPeople ?? [],
  userData: raw.userData ?? null,
});

export const useShow = (id: string) => useTitle<Show>("show", id, normalise);
