"use client";

import type { ComponentType } from "react";
import dynamic from "next/dynamic";
import type { QueryClient } from "@tanstack/react-query";
import type { UserPreferences } from "@/hooks/use-user-preferences";
import { nextEpisode } from "@/lib/tv/next-episode";
import { KINDS, type StageKind } from "../domains";
import type { PlayerTrack } from "@/providers/music-player-provider";
import { tracksOf, warmAlbum, warmArtist } from "../music/data";
import type { WallMovie } from "./items";

// What can be done with one tile, by the kind of thing it shows. The menus, the
// rating and the writes read it, on a wall and on every page that borrows them.

// Heavy, rarely opened: loaded on first use.
const MovieMetadataEditor = dynamic(() => import("@/components/movie/movie-metadata-editor").then((m) => m.MovieMetadataEditor), { ssr: false });
const PersonMetadataEditor = dynamic(() => import("@/components/people/person-metadata-editor").then((m) => m.PersonMetadataEditor), { ssr: false });
const TvShowMetadataEditor = dynamic(() => import("@/components/tv/tv-show-metadata-editor").then((m) => m.TvShowMetadataEditor), { ssr: false });
const AlbumEditor = dynamic(() => import("../music/editor").then((m) => m.AlbumEditor), { ssr: false });
const ArtistEditor = dynamic(() => import("../music/editor").then((m) => m.ArtistEditor), { ssr: false });
const MediaInfoDialog = dynamic(() => import("@/components/movie/media-info-dialog").then((m) => m.MediaInfoDialog), { ssr: false });

type Prefs = Partial<UserPreferences> | undefined;
type Panel = ComponentType<{ id: string; open: boolean; onOpenChange: (o: boolean) => void }>;

/** What a player is given. */
export interface Playable {
  /** The web player. */
  page: string;
  /** For desktop players: see launchExternal. */
  api: string;
  at: { disc?: number | null; t?: number };
}

interface TileKind {
  /** Parts of the rating, and how much each one counts. Without it there is nothing of mine about it: no rating, no heart. */
  dimensions?: (p: Prefs) => { names: string[]; weights: Record<string, number> | undefined };
  /** The rating dialog says which tier it makes. */
  tier?: boolean;
  /** Can be marked as watched. */
  watched?: boolean;
  /** What "play" starts; null when there is nothing. `resume`: from where it was left. */
  play?: (m: WallMovie, resume: boolean) => Promise<Playable | null>;
  /** For the music player instead. */
  tracks?: (client: QueryClient, id: string) => Promise<PlayerTrack[]>;
  /** Pointed at: have ready what its page and "play" need. */
  warm?: (client: QueryClient, id: string) => void;
  Info?: Panel;
  // ── for admins
  Editor?: Panel;
  images?: "movie" | "person" | "tvshow";
  /** Keys of the messages. */
  remove?: { title: string; confirm: string; files: string; warning: string };
}

interface Episode {
  id: string;
  seasonNumber: number;
  episodeNumber: number;
  isPlayed: boolean;
  playbackPositionSeconds: number;
}

const episode = (id: string, t: number | null | undefined): Playable => ({ page: `/tv/episodes/${id}/play`, api: `/api/tv/episodes/${id}`, at: { t: t || undefined } });

const ofPeople = (p: Prefs) => ({ names: p?.personRatingDimensions ?? [], weights: p?.personDimensionWeights });

export const TILES: Record<StageKind, TileKind> = {
  movie: {
    dimensions: (p) => ({ names: p?.movieRatingDimensions ?? [], weights: p?.movieDimensionWeights }),
    watched: true,
    play: async (m, resume) => {
      const disc = m.currentDisc && m.currentDisc > 1 ? m.currentDisc : null;
      return { page: `/movies/${m.id}/play${disc ? `?disc=${disc}` : ""}`, api: `/api/movies/${m.id}`, at: { disc, t: resume ? (m.playbackPositionSeconds ?? undefined) : undefined } };
    },
    Info: ({ id, ...p }) => <MediaInfoDialog movieId={id} {...p} />,
    Editor: ({ id, ...p }) => <MovieMetadataEditor movieId={id} {...p} />,
    images: "movie",
    remove: { title: "movies.deleteMovie", confirm: "movies.confirmDeleteMovie", files: "movies.deleteLocalFiles", warning: "movies.deleteLocalFilesWarning" },
  },
  person: {
    dimensions: ofPeople,
    tier: true,
    Editor: ({ id, ...p }) => <PersonMetadataEditor personId={id} {...p} />,
    images: "person",
    remove: { title: "person.deletePerson", confirm: "person.confirmDeletePerson", files: "person.deleteLocalFiles", warning: "person.deleteLocalFilesWarning" },
  },
  show: {
    dimensions: (p) => ({ names: p?.tvShowRatingDimensions ?? [], weights: p?.tvShowDimensionWeights }),
    play: async (m) => {
      if (m.episode) return episode(m.episode.id, m.playbackPositionSeconds);
      const r = await fetch(`${KINDS.show.api}/${m.id}`);
      if (!r.ok) throw new Error(String(r.status));
      const { seasons } = (await r.json()) as { seasons: { episodes: Episode[] }[] };
      const next = nextEpisode(seasons.flatMap((s) => s.episodes));
      return next && episode(next.id, next.playbackPositionSeconds);
    },
    Editor: ({ id, ...p }) => <TvShowMetadataEditor showId={id} {...p} />,
    images: "tvshow",
    remove: { title: "tv.deleteShow", confirm: "tv.confirmDeleteShow", files: "tv.deleteLocalFiles", warning: "tv.deleteLocalFilesWarning" },
  },
  // there is nothing yet that could edit or delete them
  tvPerson: { dimensions: ofPeople, tier: true },
  album: {
    tracks: (client, id) => tracksOf(client, "album", id),
    warm: warmAlbum,
    Editor: AlbumEditor,
    remove: { title: "music.deleteAlbum", confirm: "music.confirmDeleteAlbum", files: "music.deleteSourceFiles", warning: "music.deleteSourceFilesWarning" },
  },
  artist: {
    tracks: (client, id) => tracksOf(client, "artist", id),
    warm: warmArtist,
    Editor: ArtistEditor,
    remove: { title: "music.deleteArtist", confirm: "music.confirmDeleteArtist", files: "music.deleteSourceFiles", warning: "music.deleteSourceFilesWarning" },
  },
};
