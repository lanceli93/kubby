"use client";

import { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { Star, Heart, MoreHorizontal, ImageIcon, Pencil, Trash2 } from "lucide-react";
import { resolveImageSrc } from "@/lib/image-utils";
import { getTier, getTierColor, getTierBorderColor, getTierGlow } from "@/lib/tier";
import { useUserPreferences } from "@/hooks/use-user-preferences";
import { useIsAdmin } from "@/hooks/use-is-admin";
import { rem } from "@/hooks/use-root-scale";
import { useTranslations } from "next-intl";
import { TiltCard } from "@/components/ui/tilt-card";
import { TierFx, TierFxSurface } from "@/components/ui/tier-fx";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { ImageEditorDialog } from "@/components/shared/image-editor-dialog";
import { PersonMetadataEditor } from "@/components/people/person-metadata-editor";
import { useUiMode } from "@/liquid/shell/liquid-root";

interface PersonCardProps {
  id: string;
  name: string;
  role?: string;
  photoPath?: string | null;
  photoBlur?: string | null;
  personalRating?: number | null;
  age?: number | null;
  size?: "sm" | "md" | "lg" | "movie";
  isFavorite?: boolean;
  onToggleFavorite?: () => void;
  onDelete?: (deleteFiles: boolean) => void;
  /** Route the card links to (default `/people` — the cinema domain). TV cast
   *  passes `/tv/people` so it stays inside its own domain and never resolves a
   *  tv_people id against the cinema people table. */
  hrefBase?: string;
  /** Suppress the edit/edit-images/delete menu + rating/tier badges. The menu's
   *  dialogs (PersonMetadataEditor / ImageEditorDialog) hit the cinema
   *  /api/people endpoints, so a TV person card (read-only) must hide it. */
  readonly?: boolean;
}

// Design px (16px = 1rem); rendered via rem() so cards scale with the root font-size.
const sizeConfig = {
  sm: { width: 140, height: 210 },
  md: { width: 160, height: 240 },
  lg: { width: 240, height: 340 },
  movie: { width: 180, height: 270 },
};

export function PersonCard({
  id,
  name,
  role,
  photoPath,
  photoBlur,
  personalRating,
  age,
  size = "sm",
  isFavorite,
  onToggleFavorite,
  onDelete,
  hrefBase = "/people",
  readonly = false,
}: PersonCardProps) {
  const { width, height } = sizeConfig[size];
  const t = useTranslations("person");
  const tMeta = useTranslations("metadata");
  const tCommon = useTranslations("common");
  const tMovies = useTranslations("movies");
  const { data: prefs } = useUserPreferences();
  // The ⋯ menu is all admin-only actions (edit metadata / images / delete).
  const isAdmin = useIsAdmin();
  const showMenu = !readonly && isAdmin;
  const showTierBadge = prefs?.showPersonTierBadge !== false;
  const showRatingBadge = prefs?.showPersonRatingBadge !== false;
  // Film pages (liquid UI): flat, still cards. TV keeps the tilting ones.
  const liquid = useUiMode() === "liquid";
  const showTierFx = !liquid && prefs?.showTierEffects !== false;
  const [imgError, setImgError] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [imageEditorOpen, setImageEditorOpen] = useState(false);
  const [metadataOpen, setMetadataOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteFiles, setDeleteFiles] = useState(false);

  return (
    <div className={`group flex-shrink-0 ${liquid ? "" : `transition-[scale] duration-200 ease-out ${menuOpen ? "scale-[1.03]" : "hover:scale-[1.03]"}`}`} style={{ width: rem(width) }}>
    <Link
      href={`${hrefBase}/${id}`}
    >
      {/* Photo shell — NOT overflow-hidden so tilt + ambient glow can bleed.
          The tilting subtree (image + badges + hover bar) is wrapped in
          TiltCard so it all tilts as one object; the hover bar uses a gradient
          scrim, not backdrop-blur (preserve-3d breaks backdrop-filter on
          descendants in Chromium). */}
      <div className="relative" style={{ width: rem(width), height: rem(height) }}>
        <TiltCard glow={liquid ? null : photoBlur} disabled={liquid || menuOpen} className="h-full w-full">
          {/* Tier rarity FX — rim/glow behind the photo box, rides the tilt */}
          <TierFx rating={personalRating} enabled={showTierFx} seed={id} />
          <div className="relative h-full w-full overflow-hidden rounded-md bg-[var(--surface)] ring-1 ring-white/[0.06] liquid:rounded-[0.7rem] liquid:ring-white/10 liquid:transition-shadow liquid:group-hover:ring-white/40">
            {photoPath && !imgError ? (
              <Image
                src={resolveImageSrc(photoPath, width * 2)}
                alt={name}
                fill
                className="object-cover transition-fluid"
                sizes={`${width}px`}
                onError={() => setImgError(true)}
                {...(photoBlur ? { placeholder: "blur" as const, blurDataURL: photoBlur } : {})}
              />
            ) : (
              <div className="flex h-full items-center justify-center text-muted-foreground text-3xl">
                {name[0]?.toUpperCase()}
              </div>
            )}
            <TierFxSurface rating={personalRating} enabled={showTierFx} seed={id} />

            {/* Tier badge — top-left, lifts on tilt */}
            {showTierBadge && personalRating != null && personalRating > 0 && (() => {
              const tier = getTier(personalRating);
              return (
                <div className={`tilt-lift absolute left-1.5 top-1.5 z-[4] glass-badge rounded-md px-1.5 py-0.5 text-[0.6875rem] font-black tracking-wider ${getTierColor(tier)} ${getTierGlow(tier)}`} style={{ "--tilt-lift": "22px" } as React.CSSProperties}>
                  {tier}
                </div>
              );
            })()}

            {/* Personal rating badge — top-right, lifts on tilt */}
            {showRatingBadge && personalRating != null && personalRating > 0 && (
              <div className="tilt-lift absolute right-1.5 top-1.5 z-[4] flex items-center gap-0.5 glass-badge rounded-full px-1.5 py-0.5" style={{ "--tilt-lift": "22px" } as React.CSSProperties}>
                <Star className="h-3 w-3 fill-[var(--gold)] text-[var(--gold)]" />
                <span className="text-[0.6875rem] font-medium text-[var(--gold)]">
                  {personalRating.toFixed(1)}
                </span>
              </div>
            )}

            {/* Hover overlay bar — gradient scrim (not backdrop-blur, which
                doesn't render inside preserve-3d), sits on the photo plane so
                it tilts with the card. A readonly card (TV cast) with no
                favorite handler renders no bar at all — its ⋯ menu edits the
                cinema people tables, which must not touch a tv_people id. */}
            {(onToggleFavorite || showMenu) && (
            <div className={`absolute inset-x-0 bottom-0 flex items-center ${onToggleFavorite ? "justify-between" : "justify-end"} px-3 pt-6 pb-2.5 bg-gradient-to-t from-black/85 via-black/55 to-transparent transition-opacity duration-200 ease-out z-[5] ${menuOpen ? "opacity-100" : "opacity-0 group-hover:opacity-100"}`}>
              {onToggleFavorite && (
                <button
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    onToggleFavorite();
                  }}
                  className="flex h-7 w-7 items-center justify-center rounded-full transition-colors hover:bg-white/20"
                >
                  <Heart className={`h-4 w-4 ${isFavorite ? "fill-red-500 text-red-500" : "text-white/70"}`} />
                </button>
              )}
              {showMenu && (
              <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen} modal={false}>
                <DropdownMenuTrigger asChild>
                  <button
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                    }}
                    className="flex h-7 w-7 items-center justify-center rounded-full text-white/70 transition-colors hover:bg-white/20"
                    aria-label={tMovies("moreOptions")}
                  >
                    <MoreHorizontal className="h-4 w-4" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  align="end"
                  className="w-48 border-white/10 bg-black/70 backdrop-blur-xl"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                  }}
                >
                  <DropdownMenuItem
                    onClick={(e) => {
                      e.stopPropagation();
                      setMetadataOpen(true);
                    }}
                  >
                    <Pencil className="h-4 w-4" />
                    {tMeta("editMetadata")}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={(e) => {
                      e.stopPropagation();
                      setImageEditorOpen(true);
                    }}
                  >
                    <ImageIcon className="h-4 w-4" />
                    {tMeta("editImages")}
                  </DropdownMenuItem>
                  {onDelete && (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        variant="destructive"
                        onClick={(e) => {
                          e.stopPropagation();
                          setDeleteOpen(true);
                        }}
                      >
                        <Trash2 className="h-4 w-4" />
                        {t("deletePerson")}
                      </DropdownMenuItem>
                    </>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
              )}
            </div>
            )}
          </div>
        </TiltCard>
      </div>

      {/* Name & role below poster */}
      <div className="mt-1.5 px-0.5 text-center">
        <p className="truncate text-sm font-medium text-foreground">{name}</p>
        {role && (
          <p className="truncate text-xs text-muted-foreground">{role}</p>
        )}
        {age != null && (
          <p className="truncate text-xs text-muted-foreground/70">{t("filmedAtAge", { age })}</p>
        )}
      </div>
    </Link>

      {/* Dialogs rendered lazily — only mount when opened to minimize DOM overhead */}
      {metadataOpen && (
        <PersonMetadataEditor
          personId={id}
          open={metadataOpen}
          onOpenChange={setMetadataOpen}
        />
      )}
      {imageEditorOpen && (
        <ImageEditorDialog
          open={imageEditorOpen}
          onOpenChange={setImageEditorOpen}
          entityType="person"
          entityId={id}
          entityName={name}
        />
      )}
      {deleteOpen && (
        <Dialog open={deleteOpen} onOpenChange={(open) => { setDeleteOpen(open); if (!open) setDeleteFiles(false); }}>
          <DialogContent className="!bg-black/40 border-white/[0.06] backdrop-blur-xl sm:max-w-[25rem]">
            <DialogHeader>
              <DialogTitle>{t("deletePerson")}</DialogTitle>
              <DialogDescription>{t("confirmDeletePerson")}</DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-2 px-1">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={deleteFiles}
                  onChange={(e) => setDeleteFiles(e.target.checked)}
                  className="h-4 w-4 rounded border-white/20 accent-destructive"
                />
                <span className="text-sm text-foreground">{t("deleteLocalFiles")}</span>
              </label>
              {deleteFiles && (
                <p className="text-xs text-destructive pl-6">{t("deleteLocalFilesWarning")}</p>
              )}
            </div>
            <DialogFooter>
              <button
                onClick={() => setDeleteOpen(false)}
                className="rounded-lg px-4 py-2.5 text-sm text-muted-foreground transition-colors hover:text-foreground cursor-pointer"
              >
                {tCommon("cancel")}
              </button>
              <button
                onClick={() => {
                  onDelete?.(deleteFiles);
                  setDeleteOpen(false);
                  setDeleteFiles(false);
                }}
                className="rounded-lg bg-destructive px-4 py-2.5 text-sm font-semibold text-destructive-foreground transition-colors hover:bg-destructive/90 cursor-pointer"
              >
                {tCommon("confirm")}
              </button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
