import type { PersonEntry, TitleEntry, WallMovie, WallPerson } from "../wall/items";
import type { AlbumRow, ArtistRow } from "./types";

// Albums and artists in the words of the wall: a title with a poster, a person with a portrait.

export const albumTitle = (r: AlbumRow): WallMovie => ({ ...r, posterPath: r.coverPath, posterBlur: r.coverBlur, artist: r.artistName });
export const artistPerson = (r: ArtistRow): WallPerson => ({
  ...r, type: "artist", photoPath: r.imagePath ?? r.coverPath, photoBlur: r.imagePath ? r.imageBlur : r.coverBlur, movieCount: r.albumCount ?? 0,
});

export const albumEntry = (r: AlbumRow): TitleEntry => ({ kind: "album", section: "grid", movie: albumTitle(r) });
export const artistEntry = (r: ArtistRow): PersonEntry => ({ kind: "artist", section: "grid", person: artistPerson(r) });
