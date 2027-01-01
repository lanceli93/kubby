"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { Disc3, Heart, Pencil, Play, Trash2, UserRound } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { fetchOk } from "@/components/shared/use-error-toast";
import { useIsAdmin } from "@/hooks/use-is-admin";
import { MUSIC_KEYS } from "./data";
import type { Track } from "./types";

const Editor = dynamic(() => import("@/components/music/music-metadata-editor").then((m) => m.MusicMetadataEditor), { ssr: false });
const Delete = dynamic(() => import("@/components/music/music-delete-dialog").then((m) => m.MusicDeleteDialog), { ssr: false });

export interface TrackRequest {
  track: Track;
  /** Viewport px; the menu opens here. */
  x: number;
  y: number;
}

/** What can be done with a song. One menu for all rows, at the pointer or below the button. */
export function TrackMenu({ request, onClose, onPlay, onFavorite, onError, links }: {
  request: TrackRequest | null;
  onClose: () => void;
  onPlay: (t: Track) => void;
  onFavorite: (t: Track) => void;
  onError: (text: string) => void;
  /** The list mixes albums: offer the ways to the album and the artist. */
  links?: boolean;
}) {
  const t = useTranslations("music");
  const w = useTranslations("musicPages");
  const p = useTranslations("musicPlayer");
  const router = useRouter();
  const client = useQueryClient();
  const isAdmin = useIsAdmin();
  const [panel, setPanel] = useState<{ kind: "edit" | "delete"; track: Track } | null>(null);
  const [shown, setShown] = useState<TrackRequest | null>(null); // stays while the menu fades out
  if (request && request !== shown) setShown(request);
  const remove = useMutation({
    mutationFn: ({ id, files }: { id: string; files: boolean }) => fetchOk(`/api/music/tracks/${id}${files ? "?deleteFiles=true" : ""}`, { method: "DELETE" }),
    onSuccess: () => MUSIC_KEYS.forEach((queryKey) => void client.invalidateQueries({ queryKey })),
    onError: () => onError(t("deleteFailed")),
  });
  const track = shown?.track;
  return (
    <>
      <DropdownMenu open={!!request} onOpenChange={(o) => !o && onClose()} modal={false}>
        <DropdownMenuTrigger asChild>
          <span aria-hidden tabIndex={-1} className="pointer-events-none fixed h-0 w-0" style={{ left: shown?.x ?? 0, top: shown?.y ?? 0 }} />
        </DropdownMenuTrigger>
        {track && (
          <DropdownMenuContent align="start" sideOffset={4} className="w-52" onCloseAutoFocus={(e) => e.preventDefault()}>
            <DropdownMenuItem onClick={() => onPlay(track)}><Play className="h-4 w-4" />{t("play")}</DropdownMenuItem>
            <DropdownMenuItem onClick={() => onFavorite(track)}>
              <Heart className={`h-4 w-4 ${track.isFavorite ? "fill-red-400 text-red-400" : ""}`} />
              {p(track.isFavorite ? "unfavorite" : "favorite")}
            </DropdownMenuItem>
            {links && (track.albumId || track.artistId) && <DropdownMenuSeparator />}
            {links && track.albumId && <DropdownMenuItem onClick={() => router.push(`/music/albums/${track.albumId}`)}><Disc3 className="h-4 w-4" />{w("toAlbum")}</DropdownMenuItem>}
            {links && track.artistId && <DropdownMenuItem onClick={() => router.push(`/music/artists/${track.artistId}`)}><UserRound className="h-4 w-4" />{w("toArtist")}</DropdownMenuItem>}
            {isAdmin && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => setPanel({ kind: "edit", track })}><Pencil className="h-4 w-4" />{t("editTrack")}</DropdownMenuItem>
                <DropdownMenuItem variant="destructive" onClick={() => setPanel({ kind: "delete", track })}><Trash2 className="h-4 w-4" />{t("deleteTrack")}</DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        )}
      </DropdownMenu>
      {panel?.kind === "edit" && (
        <Editor type="track" id={panel.track.id} open onOpenChange={(o) => !o && setPanel(null)} initial={panel.track} invalidateKeys={MUSIC_KEYS} />
      )}
      {panel?.kind === "delete" && (
        <Delete
          open onOpenChange={(o) => !o && setPanel(null)} title={t("deleteTrack")} name={panel.track.title} description={t("confirmDeleteTrack")}
          onConfirm={(files) => remove.mutate({ id: panel.track.id, files })}
        />
      )}
    </>
  );
}
