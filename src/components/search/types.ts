import type { BookmarkSearchResult } from "./bookmark-search-card";

export interface MovieHit {
  id: string;
  title: string;
  year?: number | null;
  posterPath?: string | null;
  posterBlur?: string | null;
  communityRating?: number | null;
  personalRating?: number | null;
  videoWidth?: number | null;
  videoHeight?: number | null;
}

export interface PersonHit {
  id: string;
  name: string;
  type: string;
  photoPath?: string | null;
  photoBlur?: string | null;
  personalRating?: number | null;
  movieCount?: number;
}

export interface GroupHit {
  name: string;
  movieCount: number;
  previewMovies: MovieHit[];
}

// TV results are a separate result set (own tables, own routes) and are never
// merged into the cinema arrays.
export interface TvShowHit {
  id: string;
  title: string;
  year?: number | null;
  posterPath?: string | null;
  posterBlur?: string | null;
}

export interface TvEpisodeHit {
  id: string;
  showId: string;
  showTitle: string;
  seasonNumber: number;
  episodeNumber: number;
  title?: string | null;
  stillPath?: string | null;
}

export interface TvPersonHit {
  id: string;
  name: string;
  type: string;
  photoPath?: string | null;
  photoBlur?: string | null;
}

export interface TvBookmarkHit {
  id: string;
  timestampSeconds: number;
  iconType?: string | null;
  tags?: string[];
  note?: string | null;
  thumbnailPath?: string | null;
  thumbnailAspect?: number | null;
  episodeId: string;
  seasonNumber: number;
  episodeNumber: number;
  showTitle: string;
  showPosterPath?: string | null;
}

interface Hits<T> {
  items: T[];
  totalCount: number;
}

export interface SearchResults {
  movies: Hits<MovieHit>;
  genres: Hits<GroupHit>;
  tags: Hits<GroupHit>;
  people: Hits<PersonHit>;
  bookmarks: Hits<BookmarkSearchResult>;
  tvShows: TvShowHit[];
  tvEpisodes: TvEpisodeHit[];
  tvPeople: TvPersonHit[];
  tvBookmarks: TvBookmarkHit[];
}

export const CATEGORIES = ["all", "movies", "people", "bookmarks", "genres", "tags"] as const;
export type Category = (typeof CATEGORIES)[number];
/** Categories the API pages through with `offset`. */
export type PagedCategory = "movies" | "people" | "bookmarks";
export const isPaged = (c: Category): c is PagedCategory => c === "movies" || c === "people" || c === "bookmarks";
