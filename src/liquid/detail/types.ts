// What the film APIs return, as far as this page uses it.

export interface Disc {
  id: string;
  discNumber: number;
  label?: string | null;
  posterPath?: string | null;
  runtimeSeconds?: number | null;
  fileSize?: number | null;
  videoWidth?: number | null;
  videoHeight?: number | null;
}

export interface CastMember {
  id: string;
  name: string;
  role?: string | null;
  photoPath?: string | null;
  photoBlur?: string | null;
  personalRating?: number | null;
  isFavorite?: boolean | null;
  ageAtRelease?: number | null;
}

export interface UserData {
  isPlayed: boolean;
  isFavorite: boolean;
  playbackPositionSeconds: number;
  currentDisc?: number;
  personalRating?: number | null;
  dimensionRatings?: Record<string, number> | null;
}

export interface Movie {
  id: string;
  title: string;
  originalTitle?: string | null;
  overview?: string | null;
  tagline?: string | null;
  year?: number | null;
  premiereDate?: string | null;
  runtimeMinutes?: number | null;
  runtimeSeconds?: number | null;
  communityRating?: number | null;
  officialRating?: string | null;
  genres: string[];
  studios: string[];
  tags: string[];
  country?: string | null;
  posterPath?: string | null;
  posterBlur?: string | null;
  /** undefined = this list row did not say (null = the film has none). */
  fanartPath?: string | null;
  tmdbId?: string | null;
  imdbId?: string | null;
  videoCodec?: string | null;
  audioCodec?: string | null;
  videoWidth?: number | null;
  videoHeight?: number | null;
  audioChannels?: number | null;
  container?: string | null;
  fileSize?: number | null;
  dateAdded?: string | null;
  mediaLibraryId?: string;
  discCount?: number | null;
  discs: Disc[];
  cast: CastMember[];
  directors: { id: string; name: string }[];
  allPeople: { id: string; name: string; type: string }[];
  userData: UserData | null;
}

export interface Bookmark {
  id: string;
  timestampSeconds: number;
  discNumber?: number | null;
  iconType?: string | null;
  tags?: string[];
  note?: string | null;
  thumbnailPath?: string | null;
  thumbnailAspect?: number | null;
  /** 360° view at that moment. */
  viewState?: { lon: number; lat: number; fov: number } | null;
}

export interface CustomIcon {
  id: string;
  label: string;
  imagePath: string;
  dotColor?: string | null;
}
