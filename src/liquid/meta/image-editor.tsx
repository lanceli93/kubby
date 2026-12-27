"use client";

import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useErrorToast } from "@/components/shared/use-error-toast";
import { ArtSlot, useArtwork, type ArtEntity } from "./artwork";
import { focusPanel, getRecord } from "./prefetch";

interface Pictures {
  posterPath?: string | null;
  photoPath?: string | null;
  fanartPath?: string | null;
  fanartSource?: "own" | "movie" | null;
}

export function LiquidImageEditor({ open, onOpenChange, entityType, entityId, entityName }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  entityType: ArtEntity;
  entityId: string;
  entityName: string;
}) {
  const t = useTranslations("metaEdit");
  const tm = useTranslations("metadata");
  const { showError, errorToast } = useErrorToast();
  const art = useArtwork(entityType, entityId);
  const [api, key] = entityType === "movie" ? ["movies", "movie"] : entityType === "tvshow" ? ["tv", "tv-show"] : ["people", "person"];
  const { data } = useQuery<Pictures>({ queryKey: [key, entityId, "images"], queryFn: () => getRecord(`/api/${api}/${entityId}`), enabled: open });
  const borrowed = entityType === "person" && data?.fanartSource === "movie";
  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent aria-describedby={undefined} className="mt-images sm:max-w-[min(60rem,calc(100vw-3rem))]" onOpenAutoFocus={focusPanel} onKeyDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()}>
          <div className="pr-10">
            <DialogTitle className="leading-snug">{tm("editImages")}</DialogTitle>
            <p className="mt-1 truncate text-[0.9rem] text-[var(--lq-text-2)]">{entityName}</p>
          </div>
          <div className="mt-images-row">
            <ArtSlot kind="poster" src={data?.posterPath ?? data?.photoPath} label={entityType === "person" ? t("photo") : tm("poster")} width={720} art={art} onError={showError} />
            <ArtSlot kind="fanart" src={data?.fanartPath} label={t("fanart")} width={1280} art={art} onError={showError} removable={!borrowed} note={borrowed ? t("borrowed") : undefined} />
          </div>
          <p className="text-[0.84rem] text-[var(--lq-text-3)]">{t("imagesHint")}</p>
        </DialogContent>
      </Dialog>
      {errorToast}
    </>
  );
}
