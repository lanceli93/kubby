"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { BookImage, FolderPlus, ImageMinus, Trash2, X } from "lucide-react";
import { useIsAdmin } from "@/hooks/use-is-admin";
import { cn } from "@/lib/utils";
import { fetchJsonOrThrow } from "@/lib/photos/fetch-json";
import { Glass } from "../glass";
import { AddToAlbum, DeletePhotos } from "./dialogs";
import { dropPhotos } from "./timeline";
import type { Scope } from "./types";
import type { Selection } from "./use-selection";
import styles from "./photos.module.css";

/** What can be done with the selected photos. */
export function SelectBar({ selection, scope, say }: { selection: Selection; scope: Scope; say: (text: string, good?: boolean) => void }) {
  const t = useTranslations("photos");
  const qc = useQueryClient();
  const isAdmin = useIsAdmin();
  const [dialog, setDialog] = useState<"add" | "delete" | null>(null);
  const { albumId } = scope;
  const ids = [...selection.items.keys()];
  const n = ids.length;
  // An album holds photos of its own library only.
  const libraries = new Set([...selection.items.values()].map((p) => p.libraryId));
  const [library] = libraries;

  const change = useMutation({
    mutationFn: (what: "cover" | "remove") =>
      what === "cover"
        ? fetchJsonOrThrow(`/api/photos/albums/${albumId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ coverItemId: ids[0] }) })
        : fetchJsonOrThrow(`/api/photos/albums/${albumId}/items`, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ itemIds: ids }) }),
    onSuccess: (_, what) => {
      if (what === "remove") dropPhotos(qc, scope, new Set(ids));
      else say(t("coverSet"));
      void qc.invalidateQueries({ queryKey: ["photo-album", albumId] });
      void qc.invalidateQueries({ queryKey: ["photo-albums"] });
      selection.stop();
    },
    onError: () => say(t("actionFailed"), false),
  });

  return (
    <>
      <Glass shape="pill" role="toolbar" aria-label={t("selectedCount", { count: n })} className={styles.bar}>
        <button type="button" className={cn("focus-ring", styles.tool)} aria-label={t("cancel")} title={t("cancel")} onClick={selection.stop}>
          <X />
        </button>
        <output>{n ? t("selectedCount", { count: n }) : t("selectHint")}</output>
        <Act icon={<FolderPlus />} label={t("addToAlbum")} short={t("shortAdd")} hint={libraries.size > 1 ? t("mixedLibraries") : undefined} disabled={!n || libraries.size > 1} onClick={() => setDialog("add")} />
        {albumId && <Act icon={<BookImage />} label={t("setAsCover")} short={t("shortCover")} disabled={n !== 1 || change.isPending} onClick={() => change.mutate("cover")} />}
        {albumId && <Act icon={<ImageMinus />} label={t("removeFromAlbum")} short={t("shortRemove")} disabled={!n || change.isPending} onClick={() => change.mutate("remove")} />}
        {isAdmin && <Act icon={<Trash2 />} label={t("delete")} danger disabled={!n} onClick={() => setDialog("delete")} />}
      </Glass>
      {dialog === "add" && (
        <AddToAlbum
          libraryId={library} itemIds={ids} onClose={() => setDialog(null)}
          onDone={() => {
            setDialog(null);
            selection.stop();
          }}
        />
      )}
      {dialog === "delete" && (
        <DeletePhotos
          ids={ids} onClose={() => setDialog(null)}
          onDeleted={(r) => {
            setDialog(null);
            dropPhotos(qc, scope, new Set(r.deleted));
            selection.stop();
            if (r.failed.length) say(t("deletePartial", { deleted: r.deleted.length, failed: r.failed.length }), false);
            else say(t("deletedCount", { count: r.deleted.length }));
          }}
        />
      )}
    </>
  );
}

function Act({ icon, label, short = label, hint, danger, ...rest }: {
  icon: React.ReactNode;
  label: string;
  /** Fits under the icon on a phone. */
  short?: string;
  hint?: string;
  danger?: boolean;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button type="button" className={cn("focus-ring", styles.act)} title={hint ?? label} aria-label={label} data-danger={danger || undefined} {...rest}>
      {icon}
      <span>{label}</span>
      <span>{short}</span>
    </button>
  );
}
