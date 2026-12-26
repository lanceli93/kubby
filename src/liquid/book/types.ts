export interface BookImage {
  /** Path as returned by the gallery API; goes through resolveImageSrc(). */
  path: string;
  width?: number | null;
  height?: number | null;
}

export interface BookWork {
  title: string;
  year?: number | null;
}

/** Only facts go on the pages, so everything except the name is optional. */
export interface BookPerson {
  /** Links a <BookCover> to the <PhotoBook> that opens from it. */
  id: string;
  name: string;
  /** Second name line, e.g. the Chinese name. */
  altName?: string | null;
  birthDate?: string | null;
  birthYear?: number | null;
  placeOfBirth?: string | null;
  personalRating?: number | null;
  photoPath?: string | null;
  works?: BookWork[];
}

/** Localised words that get printed on the pages. */
export interface BookLabels {
  photos: string;
  born: string;
  work: string;
  works: string;
  rating: string;
  birthDate: string | null;
}

export interface BookState {
  ready: boolean;
  closing: boolean;
  /** Spreads turned so far; 0 is the title page, `total` the closing page. */
  spread: number;
  total: number;
  zoomed: boolean;
  single: boolean;
  canPrev: boolean;
  canNext: boolean;
  /** Image indexes printed on the visible pages, reading order. */
  images: number[];
}

export interface PxRect {
  x: number;
  y: number;
  w: number;
  h: number;
}
