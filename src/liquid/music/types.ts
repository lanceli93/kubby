export interface Track {
  id: string;
  title: string;
  trackNumber?: number | null;
  discNumber?: number | null;
  durationSeconds?: number | null;
  artistName?: string;
  /** Only in lists that mix albums. */
  artistId?: string | null;
  albumId?: string | null;
  albumTitle?: string | null;
  coverPath?: string | null;
  coverBlur?: string | null;
  isFavorite?: boolean;
}

export interface AlbumRow {
  id: string;
  title: string;
  year?: number | null;
  coverPath?: string | null;
  coverBlur?: string | null;
  artistName?: string;
  artistId?: string | null;
  trackCount?: number;
}

export interface Album extends AlbumRow {
  genres: string[];
  artists: { id: string; name: string }[];
  tracks: Track[];
}

export interface ArtistRow {
  id: string;
  name: string;
  imagePath?: string | null;
  imageBlur?: string | null;
  /** Cover of their newest album, when there is no picture of them. */
  coverPath?: string | null;
  coverBlur?: string | null;
  albumCount?: number;
  trackCount?: number;
}

export interface Artist extends ArtistRow {
  sortName?: string | null;
  overview?: string | null;
  albums: AlbumRow[];
}

export interface Page<T> {
  items: T[];
  totalCount: number;
  hasMore?: boolean;
}
