export interface PhotoItem {
  id: string;
  libraryId: string;
  isVideo: boolean;
  /** Epoch ms. */
  takenAt: number;
  width: number | null;
  height: number | null;
  durationSeconds: number | null;
  fileName: string;
}

/** Which photos a timeline is made of; both null = everything. */
export interface Scope {
  libraryId: string | null;
  albumId: string | null;
}

export interface Album {
  id: string;
  libraryId: string;
  name: string;
  coverItemId: string | null;
  itemCount: number;
  /** Up to three, cover first. */
  pictures: { id: string; width: number | null; height: number | null }[];
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const thumbOf = (id: string) => `/api/photos/${id}/thumb`;
export const fileOf = (id: string) => `/api/photos/${id}/file`;
