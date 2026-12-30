"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { CheckCircle, ExternalLink, Globe, Heart, ImageIcon, Info, MonitorPlay, Pencil, Play, Shuffle, Star, Trash2, UserRound, X } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useIsAdmin } from "@/hooks/use-is-admin";
import { useUserPreferences } from "@/hooks/use-user-preferences";
import { wallOf } from "./domain";
import { entryId, entryName, isTitle, type WallEntry } from "./items";
import { TILES } from "./kinds";
import { KINDS, sceneHref } from "../domains";
import type { WallActions } from "./use-actions";

// Heavy, rarely opened: loaded on first use.
const ImageEditorDialog = dynamic(() => import("@/components/shared/image-editor-dialog").then((m) => m.ImageEditorDialog), { ssr: false });
const StarRatingDialog = dynamic(() => import("@/components/movie/star-rating-dialog").then((m) => m.StarRatingDialog), { ssr: false });

type Panel = "metadata" | "images" | "info" | "rating" | "delete";

export interface MenuRequest {
  entry: WallEntry;
  /** Viewport px; the menu opens here. */
  x: number;
  y: number;
  /** On its own page: only what the page itself does not offer. */
  here?: boolean;
}

/** Right-click / "more" menu of a tile, with the same entries and rights as the old cards. */
export function ItemMenu({ request, onClose, actions, onRemoved }: { request: MenuRequest | null; onClose: () => void; actions: WallActions; onRemoved?: (id: string) => void }) {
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
        {shown && <MenuBody entry={shown.entry} here={!!shown.here} actions={actions} open={(kind) => setPanel({ kind, entry: shown.entry })} />}
      </DropdownMenu>
      {panel && <Panels {...panel} actions={actions} onClose={() => setPanel(null)} onRemoved={onRemoved} />}
    </>
  );
}

function MenuBody({ entry, here, actions, open }: { entry: WallEntry; here: boolean; actions: WallActions; open: (p: Panel) => void }) {
  const isAdmin = useIsAdmin();
  const t = useTranslations("movies");
  const tm = useTranslations("metadata");
  const tw = useTranslations("wall");
  const to = useTranslations("openWith");
  const all = useTranslations();
  const can = TILES[entry.kind];
  const manage = isAdmin && !!(can.Editor || can.images);
  const id = entryId(entry);
  const title = isTitle(entry) ? entry : null;
  const film = title?.movie;
  const resume = entry.section === "continue";
  const favorite = isTitle(entry) ? !!entry.movie.isFavorite : !!entry.person.isFavorite;
  const href = sceneHref({ kind: entry.kind, id });
  const router = useRouter();
  const { watching } = wallOf(entry.kind);
  return (
    <DropdownMenuContent align="start" sideOffset={4} className="w-48" onCloseAutoFocus={(e) => e.preventDefault()}>
      {can.tracks && !here && (
        <>
          <DropdownMenuItem onClick={() => actions.listen(entry)}>
            <Play className="h-4 w-4" />
            {t("play")}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => actions.listen(entry, true)}>
            <Shuffle className="h-4 w-4" />
            {all("music.shuffle")}
          </DropdownMenuItem>
        </>
      )}
      {title && can.play && (
        <DropdownMenuItem onClick={() => actions.play(title)}>
          <Play className="h-4 w-4" />
          {actions.player !== "web" ? t("playExternal", { player: actions.player }) : resume && !film?.fresh ? tw("resume") : t("play")}
        </DropdownMenuItem>
      )}
      {title && can.play && actions.other && (
        <DropdownMenuItem onClick={() => actions.play(title, actions.other!)}>
          {actions.other === "web" ? <Globe className="h-4 w-4" /> : <MonitorPlay className="h-4 w-4" />}
          {actions.other === "web" ? to("playInWeb") : to("playIn", { player: actions.other })}
        </DropdownMenuItem>
      )}
      {!here && film?.artistId && (
        <DropdownMenuItem onClick={() => router.push(sceneHref({ kind: "artist", id: film.artistId! }))}>
          <UserRound className="h-4 w-4" />
          {all("musicPages.toArtist")}
        </DropdownMenuItem>
      )}
      {!here && (
        <DropdownMenuItem onClick={() => window.open(href, "_blank", "noopener")}>
          <ExternalLink className="h-4 w-4" />
          {tw("openInNewTab")}
        </DropdownMenuItem>
      )}
      {can.dimensions && (
        <>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => actions.favorite(entry.kind, id, !favorite)}>
            <Heart className={`h-4 w-4 ${favorite ? "fill-red-400 text-red-400" : ""}`} />
            {favorite ? tw("unfavorite") : t("favorite")}
          </DropdownMenuItem>
        </>
      )}
      {film && can.watched && !resume && (
        <DropdownMenuItem onClick={() => actions.watched(id, !film.isWatched)}>
          <CheckCircle className={`h-4 w-4 ${film.isWatched ? "text-green-400" : ""}`} />
          {film.isWatched ? tw("markUnwatched") : tw("markWatched")}
        </DropdownMenuItem>
      )}
      {can.dimensions && (
        <DropdownMenuItem onClick={() => open("rating")}>
          <Star className="h-4 w-4" />
          {t("setRating")}
        </DropdownMenuItem>
      )}
      {resume && watching && (
        <DropdownMenuItem onClick={() => actions.dismiss(entry.kind, id)}>
          <X className="h-4 w-4" />
          {all(watching.leave.label)}
        </DropdownMenuItem>
      )}
      {!here && (can.Info || manage) && <DropdownMenuSeparator />}
      {manage && (
        <>
          <DropdownMenuItem onClick={() => open("metadata")}>
            <Pencil className="h-4 w-4" />
            {tm("editMetadata")}
          </DropdownMenuItem>
          {can.images && (
            <DropdownMenuItem onClick={() => open("images")}>
              <ImageIcon className="h-4 w-4" />
              {tm("editImages")}
            </DropdownMenuItem>
          )}
        </>
      )}
      {can.Info && (
        <DropdownMenuItem onClick={() => open("info")}>
          <Info className="h-4 w-4" />
          {t("mediaInfo")}
        </DropdownMenuItem>
      )}
      {isAdmin && can.remove && (
        <>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onClick={() => open("delete")}>
            <Trash2 className="h-4 w-4" />
            {all(can.remove.title)}
          </DropdownMenuItem>
        </>
      )}
    </DropdownMenuContent>
  );
}

type Removed = (id: string) => void;

function Panels({ kind, entry, actions, onClose, onRemoved }: { kind: Panel; entry: WallEntry; actions: WallActions; onClose: () => void; onRemoved?: Removed }) {
  const id = entryId(entry);
  const close = (o: boolean) => {
    if (!o) onClose();
  };
  const { Editor, Info, images } = TILES[entry.kind];
  if (kind === "metadata") return Editor && <Editor id={id} open onOpenChange={close} />;
  if (kind === "images") return images && <ImageEditorDialog open onOpenChange={close} entityType={images} entityId={id} entityName={entryName(entry)} />;
  if (kind === "info") return Info && <Info id={id} open onOpenChange={close} />;
  if (kind === "rating") return <RatingPanel entry={entry} actions={actions} onClose={onClose} />;
  return <DeletePanel entry={entry} actions={actions} onClose={onClose} onRemoved={onRemoved} />;
}

interface UserData {
  personalRating: number | null;
  dimensionRatings: Record<string, number> | null;
}

function RatingPanel({ entry, actions, onClose }: { entry: WallEntry; actions: WallActions; onClose: () => void }) {
  const id = entryId(entry);
  const { data: prefs } = useUserPreferences();
  const { tier, dimensions } = TILES[entry.kind];
  const { names, weights } = dimensions?.(prefs) ?? { names: [], weights: undefined };
  const { data } = useQuery<UserData>({
    queryKey: [entry.kind, id, "user-data"],
    queryFn: () => fetch(`${KINDS[entry.kind].api}/${id}/user-data`).then((r) => r.json()),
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
      dimensions={names}
      dimensionRatings={data.dimensionRatings}
      dimensionWeights={weights}
      showTier={!!tier}
    />
  );
}

function DeletePanel({ entry, actions, onClose, onRemoved }: { entry: WallEntry; actions: WallActions; onClose: () => void; onRemoved?: Removed }) {
  const words = TILES[entry.kind].remove;
  const t = useTranslations();
  const tc = useTranslations("common");
  const [files, setFiles] = useState(false);
  if (!words) return null;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-[25rem]">
        <DialogHeader>
          <DialogTitle>{t(words.title)}</DialogTitle>
          <DialogDescription>{t(words.confirm)}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-2 px-1">
          <p className="text-sm font-medium">{entryName(entry)}</p>
          <label className="flex cursor-pointer items-center gap-2">
            <input type="checkbox" checked={files} onChange={(e) => setFiles(e.target.checked)} className="h-4 w-4 rounded border-white/20 accent-destructive" />
            <span className="text-sm text-foreground">{t(words.files)}</span>
          </label>
          {files && <p className="pl-6 text-xs text-destructive">{t(words.warning)}</p>}
        </div>
        <DialogFooter>
          <button onClick={onClose} className="cursor-pointer rounded-lg px-4 py-2.5 text-sm text-muted-foreground transition-colors hover:text-foreground">
            {tc("cancel")}
          </button>
          <button
            onClick={() => {
              actions.remove(entry.kind, entryId(entry), files, () => onRemoved?.(entryId(entry)));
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
