"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";
import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { fetchOk } from "@/components/shared/use-error-toast";
import { musicPlayer, type PlayerTrack } from "@/providers/music-player-provider";
import type { Album, AlbumRow, Artist, ArtistRow, Page, Track } from "./types";

export async function getJson<T>(url: string): Promise<T> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
}

const FRESH = 60_000;
const album = (id: string) => ({ queryKey: ["music-album", id], queryFn: () => getJson<Album>(`/api/music/albums/${id}`) });
const artist = (id: string) => ({ queryKey: ["music-artist", id], queryFn: () => getJson<Artist>(`/api/music/artists/${id}`) });

export const warmAlbum = (client: QueryClient, id: string) => void client.prefetchQuery({ ...album(id), staleTime: FRESH });
export const warmArtist = (client: QueryClient, id: string) => void client.prefetchQuery({ ...artist(id), staleTime: FRESH });

/** The wall already knows this much: enough for the first words. */
function fromLists<T extends { id: string }>(client: QueryClient, list: string, id: string): T | undefined {
  for (const [, data] of client.getQueriesData<Page<T>>({ queryKey: [list] })) {
    const hit = data?.items?.find((r) => r.id === id);
    if (hit) return hit;
  }
  return undefined;
}

const never = (n: number, e: Error) => e.message !== "404" && n < 2;

export function useAlbum(id: string) {
  const client = useQueryClient();
  const q = useQuery<Album>({
    ...album(id),
    placeholderData: () => {
      const r = fromLists<AlbumRow>(client, "music-albums", id);
      return r && { ...r, genres: [], tracks: [], artists: r.artistId ? [{ id: r.artistId, name: r.artistName ?? "" }] : [] };
    },
    retry: never,
  });
  return { album: q.data ?? null, partial: q.isPlaceholderData, missing: q.error?.message === "404", failed: q.isError, retry: () => void q.refetch() };
}

export function useArtist(id: string) {
  const client = useQueryClient();
  const q = useQuery<Artist>({
    ...artist(id),
    placeholderData: () => {
      const r = fromLists<ArtistRow>(client, "music-artists", id);
      return r && { ...r, albums: [] };
    },
    retry: never,
  });
  return { artist: q.data ?? null, partial: q.isPlaceholderData, missing: q.error?.message === "404", failed: q.isError, retry: () => void q.refetch() };
}

// ── for the player

export const toQueue = (tracks: readonly Track[], of?: Pick<Album, "id" | "title" | "coverPath" | "coverBlur">): PlayerTrack[] =>
  tracks.map((t) => ({
    id: t.id, title: t.title, artistName: t.artistName, durationSeconds: t.durationSeconds ?? null,
    albumId: of?.id ?? t.albumId, albumTitle: of?.title ?? t.albumTitle, coverPath: (of ? of.coverPath : t.coverPath) ?? null, coverBlur: (of ? of.coverBlur : t.coverBlur) ?? null,
  }));

const MOST = 200; // what the API hands out at once

/** Everything on an album, or by an artist in the order of their page. */
export async function tracksOf(client: QueryClient, kind: "album" | "artist", id: string): Promise<PlayerTrack[]> {
  if (kind === "album") {
    const a = await client.fetchQuery({ ...album(id), staleTime: FRESH });
    return toQueue(a.tracks, a);
  }
  const out: Track[] = [];
  for (let more = true; more; ) {
    const url = `/api/music/songs?artistId=${id}&sort=album&limit=${MOST}&offset=${out.length}`;
    const p = await client.fetchQuery({ queryKey: ["music-songs", "artist", url], queryFn: () => getJson<Page<Track>>(url), staleTime: FRESH });
    out.push(...p.items);
    more = !!p.hasMore && p.items.length > 0;
  }
  return toQueue(out);
}

/** Start a list. Shuffled, it begins anywhere. */
export function listen(queue: PlayerTrack[], from = 0, shuffled = false) {
  if (!queue.length) return;
  if (shuffled && !musicPlayer.state().shuffle) musicPlayer.toggleShuffle();
  musicPlayer.playAlbum(queue, shuffled ? Math.floor(Math.random() * queue.length) : from);
}

interface Now {
  id: string | null;
  albumId: string | null;
  playing: boolean;
}
let now: Now = { id: null, albumId: null, playing: false };
const readNow = () => {
  const s = musicPlayer.state();
  const t = s.queue[s.index];
  const id = t?.id ?? null;
  if (now.id !== id || now.playing !== s.isPlaying) now = { id, albumId: t?.albumId ?? null, playing: s.isPlaying };
  return now;
};
/** What is on. Unlike useMusicPlayer it stays quiet while the seconds count. */
export const useNow = () => useSyncExternalStore(musicPlayer.subscribe, readNow, readNow);

// ── writes

/** Everything a change to a song, an album or an artist may show up in. */
export const MUSIC_KEYS = [["music-album"], ["music-albums"], ["music-artist"], ["music-artists"], ["music-songs"], ["libraries"]];

/** The heart of a song: shown at once in every list, taken back if the request fails. */
export function useTrackFavorite(onError: () => void) {
  const client = useQueryClient();
  const show = useCallback(
    (id: string, isFavorite: boolean) => {
      const row = (t: Track) => (t.id === id ? { ...t, isFavorite } : t);
      client.setQueriesData<Page<Track>>({ queryKey: ["music-songs"] }, (p) => (p?.items?.some((t) => t.id === id) ? { ...p, items: p.items.map(row) } : p));
      client.setQueriesData<Album>({ queryKey: ["music-album"] }, (a) => (a?.tracks?.some((t) => t.id === id) ? { ...a, tracks: a.tracks.map(row) } : a));
    },
    [client],
  );
  const { mutate } = useMutation({
    mutationFn: ({ id, on }: { id: string; on: boolean }) =>
      fetchOk(`/api/music/tracks/${id}/user-data`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ isFavorite: on }) }),
    onMutate: ({ id, on }) => show(id, on),
    onError: (_e, { id, on }) => {
      show(id, !on);
      onError();
    },
    onSettled: (_d, _e, { id }) => void client.invalidateQueries({ queryKey: ["music-track-user-data", id] }), // the heart in the player
  });
  return useMemo(() => (t: Track) => mutate({ id: t.id, on: !t.isFavorite }), [mutate]);
}
