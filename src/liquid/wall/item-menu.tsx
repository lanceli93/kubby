"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { CheckCircle, ExternalLink, Globe, Heart, ImageIcon, Info, MonitorPlay, Pencil, Play, Star, Trash2, X } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useIsAdmin } from "@/hooks/use-is-admin";
import { useUserPreferences } from "@/hooks/use-user-preferences";
import type { WallEntry } from "./items";
import type { WallActions } from "./use-actions";

// Heavy, rarely opened: loaded on first use.
const MovieMetadataEditor = dynamic(() => import("@/components/movie/movie-metadata-editor").then((m) => m.MovieMetadataEditor), { ssr: false });
const PersonMetadataEditor = dynamic(() => import("@/components/people/person-metadata-editor").then((m) => m.PersonMetadataEditor), { ssr: false });
const MediaInfoDialog = dynamic(() => import("@/components/movie/media-info-dialog").then((m) => m.MediaInfoDialog), { ssr: false });
const ImageEditorDialog = dynamic(() => import("@/components/shared/image-editor-dialog").then((m) => m.ImageEditorDialog), { ssr: false });
const StarRatingDialog = dynamic(() => import("@/components/movie/star-rating-dialog").then((m) => m.StarRatingDialog), { ssr: false });

type Panel = "metadata" | "images" | "info" | "rating" | "delete";

export interface MenuRequest {
  entry: WallEntry;
  /** Viewport px; the menu opens here. */
  x: number;
  y: number;
}

const idOf = (e: WallEntry) => (e.kind === "movie" ? e.movie.id : e.person.id);
const nameOf = (e: WallEntry) => (e.kind === "movie" ? e.movie.title : e.person.name);

/** Right-click / "more" menu of a tile, with the same entries and rights as the old cards. */
export function ItemMenu({ request, onClose, actions }: { request: MenuRequest | null; onClose: () => void; actions: WallActions }) {
  const [panel, setPanel] = useState<{ kind: Panel; entry: WallEntry } | null>(null);
  // Keep the last request while the menu animates out.
  const [shown, setShown] = useState<MenuRequest | null>(null);
  if (request && request !== shown) setShown(request);
  return (
    <>
      <DropdownMenu open={!!request} onOpenChange={(o) => !o && onClose()} modal={false}>
        <DropdownMenuTrigger asChild>
          <span aria-hidden tabIndex={-1} className="pointer-events-none fixed h-0 w-0" style={{ left: shown?.x ?? 0, top: shown?.y ?? 0 }} />
        </DropdownMenuTrigger>
        {shown && <MenuBody entry={shown.entry} actions={actions} open={(kind) => setPanel({ kind, entry: shown.entry })} />}
      </DropdownMenu>
      {panel && <Panels {...panel} actions={actions} onClose={() => setPanel(null)} />}
    </>
  );
}

function MenuBody({ entry, actions, open }: { entry: WallEntry; actions: WallActions; open: (p: Panel) => void }) {
  const router = useRouter();
  const isAdmin = useIsAdmin();
  const t = useTranslations("movies");
  const tm = useTranslations("metadata");
  const tp = useTranslations("person");
  const tw = useTranslations("wall");
  const to = useTranslations("openWith");
  const id = idOf(entry);
  const film = entry.kind === "movie" ? entry.movie : null;
  const resume = film && entry.kind === "movie" && entry.section === "continue";
  const favorite = film ? !!film.isFavorite : entry.kind === "person" && !!entry.person.isFavorite;
  const href = film ? `/movies/${id}` : `/people/${id}`;
  return (
    <DropdownMenuContent align="start" sideOffset={4} className="w-48" onCloseAutoFocus={(e) => e.preventDefault()}>
      {film && (
        <DropdownMenuItem onClick={() => actions.play(film, !!resume)}>
          <Play className="h-4 w-4" />
          {actions.player !== "web" ? t("playExternal", { player: actions.player }) : resume ? tw("resume") : t("play")}
        </DropdownMenuItem>
      )}
      {film && actions.other && (
        <DropdownMenuItem onClick={() => actions.play(film, !!resume, actions.other!)}>
          {actions.other === "web" ? <Globe className="h-4 w-4" /> : <MonitorPlay className="h-4 w-4" />}
          {actions.other === "web" ? to("playInWeb") : to("playIn", { player: actions.other })}
        </DropdownMenuItem>
      )}
      <DropdownMenuItem onClick={() => window.open(href, "_blank", "noopener")}>
        <ExternalLink className="h-4 w-4" />
        {tw("openInNewTab")}
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuItem onClick={() => actions.favorite(entry.kind, id, !favorite)}>
        <Heart className={`h-4 w-4 ${favorite ? "fill-red-400 text-red-400" : ""}`} />
        {favorite ? tw("unfavorite") : t("favorite")}
      </DropdownMenuItem>
      {film && !resume && (
        <DropdownMenuItem onClick={() => actions.watched(id, !film.isWatched)}>
          <CheckCircle className={`h-4 w-4 ${film.isWatched ? "text-green-400" : ""}`} />
          {film.isWatched ? tw("markUnwatched") : tw("markWatched")}
        </DropdownMenuItem>
      )}
      <DropdownMenuItem onClick={() => open("rating")}>
        <Star className="h-4 w-4" />
        {t("setRating")}
      </DropdownMenuItem>
      {resume && (
        <DropdownMenuItem onClick={() => actions.dismiss(id)}>
          <X className="h-4 w-4" />
          {t("removeFromContinueWatching")}
        </DropdownMenuItem>
      )}
      {(film || isAdmin) && <DropdownMenuSeparator />}
      {isAdmin && (
        <>
          <DropdownMenuItem onClick={() => open("metadata")}>
            <Pencil className="h-4 w-4" />
            {tm("editMetadata")}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => open("images")}>
            <ImageIcon className="h-4 w-4" />
            {tm("editImages")}
          </DropdownMenuItem>
        </>
      )}
      {film && (
        <DropdownMenuItem onClick={() => open("info")}>
          <Info className="h-4 w-4" />
          {t("mediaInfo")}
        </DropdownMenuItem>
      )}
      {isAdmin && (
        <>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onClick={() => open("delete")}>
            <Trash2 className="h-4 w-4" />
            {film ? t("deleteMovie") : tp("deletePerson")}
          </DropdownMenuItem>
        </>
      )}
    </DropdownMenuContent>
  );
}

function Panels({ kind, entry, actions, onClose }: { kind: Panel; entry: WallEntry; actions: WallActions; onClose: () => void }) {
  const id = idOf(entry);
  const close = (o: boolean) => {
    if (!o) onClose();
  };
  if (kind === "metadata")
    return entry.kind === "movie" ? <MovieMetadataEditor movieId={id} open onOpenChange={close} /> : <PersonMetadataEditor personId={id} open onOpenChange={close} />;
  if (kind === "images") return <ImageEditorDialog open onOpenChange={close} entityType={entry.kind} entityId={id} entityName={nameOf(entry)} />;
  if (kind === "info") return <MediaInfoDialog movieId={id} open onOpenChange={close} />;
  if (kind === "rating") return <RatingPanel entry={entry} actions={actions} onClose={onClose} />;
  return <DeletePanel entry={entry} actions={actions} onClose={onClose} />;
}

interface UserData {
  personalRating: number | null;
  dimensionRatings: Record<string, number> | null;
}

function RatingPanel({ entry, actions, onClose }: { entry: WallEntry; actions: WallActions; onClose: () => void }) {
  const id = idOf(entry);
  const film = entry.kind === "movie";
  const { data: prefs } = useUserPreferences();
  const { data } = useQuery<UserData>({
    queryKey: [entry.kind, id, "user-data"],
    queryFn: () => fetch(`/api/${film ? "movies" : "people"}/${id}/user-data`).then((r) => r.json()),
    staleTime: 0,
    gcTime: 0,
  });
  if (!data) return null;
  return (
    <StarRatingDialog
      open
      onOpenChange={(o) => !o && onClose()}
      value={data.personalRating ?? null}
      onSave={(rating, dims) => actions.rate(entry.kind, id, rating, dims)}
      dimensions={(film ? prefs?.movieRatingDimensions : prefs?.personRatingDimensions) ?? []}
      dimensionRatings={data.dimensionRatings}
      dimensionWeights={film ? prefs?.movieDimensionWeights : prefs?.personDimensionWeights}
      showTier={!film}
    />
  );
}

function DeletePanel({ entry, actions, onClose }: { entry: WallEntry; actions: WallActions; onClose: () => void }) {
  const film = entry.kind === "movie";
  const tm = useTranslations("movies");
  const tp = useTranslations("person");
  const tc = useTranslations("common");
  const [files, setFiles] = useState(false);
  const t = film ? tm : tp;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-[25rem]">
        <DialogHeader>
          <DialogTitle>{film ? tm("deleteMovie") : tp("deletePerson")}</DialogTitle>
          <DialogDescription>{film ? tm("confirmDeleteMovie") : tp("confirmDeletePerson")}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-2 px-1">
          <p className="text-sm font-medium">{nameOf(entry)}</p>
          <label className="flex cursor-pointer items-center gap-2">
            <input type="checkbox" checked={files} onChange={(e) => setFiles(e.target.checked)} className="h-4 w-4 rounded border-white/20 accent-destructive" />
            <span className="text-sm text-foreground">{t("deleteLocalFiles")}</span>
          </label>
          {files && <p className="pl-6 text-xs text-destructive">{t("deleteLocalFilesWarning")}</p>}
        </div>
        <DialogFooter>
          <button onClick={onClose} className="cursor-pointer rounded-lg px-4 py-2.5 text-sm text-muted-foreground transition-colors hover:text-foreground">
            {tc("cancel")}
          </button>
          <button
            onClick={() => {
              actions.remove(entry.kind, idOf(entry), files);
              onClose();
            }}
            className="cursor-pointer rounded-lg bg-destructive px-4 py-2.5 text-sm font-semibold text-destructive-foreground transition-colors hover:bg-destructive/90"
          >
            {tc("confirm")}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
