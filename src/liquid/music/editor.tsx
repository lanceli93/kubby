"use client";

import { MusicMetadataEditor } from "@/components/music/music-metadata-editor";
import { MUSIC_KEYS, useAlbum, useArtist } from "./data";

// The editor wants the values it starts from; menus only know the id.

interface Props {
  id: string;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}

export function AlbumEditor({ id, ...p }: Props) {
  const { album, partial } = useAlbum(id);
  return album && !partial && <MusicMetadataEditor type="album" id={id} initial={album} invalidateKeys={MUSIC_KEYS} {...p} />;
}

export function ArtistEditor({ id, ...p }: Props) {
  const { artist, partial } = useArtist(id);
  return artist && !partial && <MusicMetadataEditor type="artist" id={id} initial={artist} invalidateKeys={MUSIC_KEYS} {...p} />;
}
