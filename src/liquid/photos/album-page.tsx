"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { Ellipsis, Pencil, SquareCheckBig, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { fetchJsonOrThrow } from "@/lib/photos/fetch-json";
import { GlassButton } from "../glass";
import { LiquidConfirm } from "../meta/confirm";
import { AlbumName, useNotice } from "./dialogs";
import { PhotoGrid } from "./grid";
import { Empty, type PageProps } from "./home";
import { SelectBar } from "./select-bar";
import type { Album } from "./types";
import { useSelection } from "./use-selection";
import styles from "./photos.module.css";

/** `/photos/album/<id>`: the same grid with a title and the album's own tools. */
export function AlbumPage({ albumId, scope, tl, grid, away, active, onOpen }: PageProps & { albumId: string }) {
  const t = useTranslations("photos");
  const qc = useQueryClient();
  const router = useRouter();
  const selection = useSelection(scope, tl);
  const [notice, say] = useNotice();
  const [dialog, setDialog] = useState<"rename" | "delete" | null>(null);
  const { data: album, isError } = useQuery({
    queryKey: ["photo-album", albumId],
    queryFn: () => fetchJsonOrThrow<Album>(`/api/photos/albums/${albumId}`),
    retry: false,
    // the list knows the name already
    placeholderData: () => qc.getQueriesData<Album[]>({ queryKey: ["photo-albums"] }).flatMap(([, l]) => l ?? []).find((a) => a.id === albumId),
  });
  const remove = useMutation({
    mutationFn: () => fetchJsonOrThrow(`/api/photos/albums/${albumId}`, { method: "DELETE" }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["photo-albums"] });
      router.replace("/photos?view=albums");
    },
    onError: () => {
      setDialog(null);
      say(t("actionFailed"), false);
    },
  });

  const head = (
    <header className={styles.head}>
      <div>
        <h1>{album?.name}</h1>
        {album && <p>{t("photoCount", { count: tl?.total ?? album.itemCount })}</p>}
      </div>
      {album && (
        <div>
          {!!tl?.total && <GlassButton icon={<SquareCheckBig />} label={t("select")} active={selection.on || undefined} onClick={selection.on ? selection.stop : selection.start} />}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <GlassButton icon={<Ellipsis />} label={t("albumOptions")} />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-44">
              <DropdownMenuItem onSelect={() => setDialog("rename")}>
                <Pencil />
                {t("renameAlbum")}
              </DropdownMenuItem>
              <DropdownMenuItem variant="destructive" onSelect={() => setDialog("delete")}>
                <Trash2 />
                {t("deleteAlbum")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      )}
    </header>
  );

  return (
    <>
      {isError ? (
        <Empty title={t("albumGone")} text={t("albumGoneHint")} />
      ) : tl?.total ? (
        <PhotoGrid ref={grid} scope={scope} tl={tl} selection={selection} onOpen={onOpen} away={away} active={active} head={head} className={styles.album} />
      ) : (
        <div className={`lq-page ${styles.scroller} ${styles.album}`}>
          {head}
          {tl && <p className={styles.none}>{t("albumEmpty")}</p>}
        </div>
      )}
      {selection.on && <SelectBar selection={selection} scope={scope} say={say} />}
      {dialog === "rename" && album && <AlbumName album={album} onClose={() => setDialog(null)} />}
      <LiquidConfirm open={dialog === "delete"} onOpenChange={(o) => setDialog(o ? "delete" : null)} busy={remove.isPending} title={t("deleteAlbum")} description={t("deleteAlbumConfirm")} confirmLabel={t("delete")} onConfirm={() => remove.mutate()} />
      {notice}
    </>
  );
}
