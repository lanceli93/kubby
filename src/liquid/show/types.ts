// What the TV APIs return, as far as these pages use it.
import type { Bookmark, CastMember, UserData } from "../detail/types";

export interface Episode {
  id: string;
  seasonNumber: number;
  episodeNumber: number;
  /** Last episode in a file that holds several. */
  episodeNumberEnd?: number | null;
  title?: string | null;
  overview?: string | null;
  stillPath?: string | null;
  airDate?: string | null;
  runtimeSeconds?: number | null;
  runtimeMinutes?: number | null;
  fileSize?: number | null;
  isPlayed: boolean;
  playbackPositionSeconds: number;
  /** 0..100 */
  progress: number;
  personalRating?: number | null;
}

export interface Season {
  id: string;
  /** 0 = specials. */
  seasonNumber: number;
  title?: string | null;
  episodes: Episode[];
}

export interface Show {
  id: string;
  title: string;
  originalTitle?: string | null;
  overview?: string | null;
  tagline?: string | null;
  year?: number | null;
  premiereDate?: string | null;
  status?: string | null;
  communityRating?: number | null;
  officialRating?: string | null;
  genres: string[];
  studios: string[];
  tags: string[];
  country: string[];
  posterPath?: string | null;
  posterBlur?: string | null;
  /** undefined = this list row did not say. */
  fanartPath?: string | null;
  tmdbId?: string | null;
  imdbId?: string | null;
  tvdbId?: string | null;
  seasonCount?: number | null;
  episodeCount?: number | null;
  dateAdded?: string | null;
  mediaLibraryId?: string;
  seasons: Season[];
  cast: CastMember[];
  directors: { id: string; name: string }[];
  allPeople: { id: string; name: string; type: string }[];
  userData: Pick<UserData, "isFavorite" | "personalRating" | "dimensionRatings"> | null;
}

/** A bookmark in one of the episodes. */
export interface ShowBookmark extends Bookmark {
  episodeId: string;
  seasonNumber: number;
  episodeNumber: number;
  episodeTitle?: string | null;
}
