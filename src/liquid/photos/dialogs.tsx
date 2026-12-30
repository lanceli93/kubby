"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { GlassToast } from "@/components/ui/glass-toast";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { usePhotoLibraries } from "@/hooks/use-photo-libraries";
import { fetchJsonOrThrow } from "@/lib/photos/fetch-json";
import { LiquidConfirm } from "../meta/confirm";
import { thumbOf, type Album } from "./types";
import styles from "./photos.module.css";

const send = <T,>(url: string, method: string, body?: unknown) =>
  fetchJsonOrThrow<T>(url, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });

/** One short message at the bottom. `[element, say]` */
export function useNotice(): [ReactNode, (text: string, good?: boolean) => void] {
  const [msg, setMsg] = useState<{ text: string; good: boolean } | null>(null);
  const timer = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);
  const say = useCallback((text: string, good = true) => {
    setMsg({ text, good });
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setMsg(null), good ? 2200 : 4000);
  }, []);
  return [
    <GlassToast key="notice" visible={!!msg} success={msg?.good ?? true} className={`z-[100] ${styles.notice}`}>
      {msg?.text}
    </GlassToast>,
    say,
  ];
}

export const albumsQuery = (libraryId: string | null) => ({
  queryKey: ["photo-albums", libraryId ?? "all"],
  queryFn: () => fetchJsonOrThrow<Album[]>(`/api/photos/albums${libraryId ? `?libraryId=${libraryId}` : ""}`),
});

/** Picks an album of the library, or makes one, and puts the photos in. */
export function AddToAlbum({ libraryId, itemIds, onClose, onDone }: {
  libraryId: string;
  itemIds: string[];
  onClose: () => void;
  /** Said and done; `onClose` when not given. */
  onDone?: () => void;
}) {
  const t = useTranslations("photos");
  const qc = useQueryClient();
  const [notice, say] = useNotice();
  const [name, setName] = useState("");
  const { data: albums } = useQuery(albumsQuery(libraryId));

  const add = useMutation({
    mutationFn: async (to: { id: string } | { name: string }) => {
      const id = "id" in to ? to.id : (await send<{ id: string }>("/api/photos/albums", "POST", { name: to.name, libraryId })).id;
      await send(`/api/photos/albums/${id}/items`, "POST", { itemIds });
      return id;
    },
    onSuccess: (id) => {
      void qc.invalidateQueries({ queryKey: ["photos", `album:${id}`] });
      void qc.invalidateQueries({ queryKey: ["photo-album", id] });
      say(t("addedToAlbum", { count: itemIds.length }));
      setTimeout(onDone ?? onClose, 800);
    },
    // Stays open: try again or pick another one.
    onError: () => say(t("actionFailed"), false),
    // Also after a failure: the new album may exist already.
    onSettled: () => qc.invalidateQueries({ queryKey: ["photo-albums"] }),
  });
  const busy = add.isPending || add.isSuccess;

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-[26rem]">
        <DialogHeader className="text-left">
          <DialogTitle>{t("addToAlbum")}</DialogTitle>
        </DialogHeader>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim() && !busy) add.mutate({ name: name.trim() });
          }}
        >
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={t("newAlbumPlaceholder")} aria-label={t("newAlbum")} autoFocus={matchMedia("(hover: hover)").matches && !albums?.length} />
          <Button type="submit" variant={name.trim() ? "default" : "outline"} disabled={!name.trim() || busy}>
            <Plus />
            {t("create")}
          </Button>
        </form>
        {!!albums?.length && (
          <ul className={styles.pick}>
            {albums.map((a) => (
              <li key={a.id}>
                <button type="button" className="focus-ring" disabled={busy} onClick={() => add.mutate({ id: a.id })}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {a.coverItemId ? <img src={thumbOf(a.coverItemId)} alt="" loading="lazy" /> : <i />}
                  <span>{a.name}</span>
                  <small>{t("photoCount", { count: a.itemCount })}</small>
                </button>
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
      {notice}
    </Dialog>
  );
}

export interface DeleteResult {
  deleted: string[];
  failed: { id: string; error: string }[];
}

/** Admins only: removes the files from disk. Stays open when nothing could be deleted. */
export function DeletePhotos({ ids, onClose, onDeleted }: { ids: string[]; onClose: () => void; onDeleted: (r: DeleteResult) => void }) {
  const t = useTranslations("photos");
  const qc = useQueryClient();
  const [notice, say] = useNotice();
  const one = ids.length === 1;
  const del = useMutation({
    mutationFn: async (): Promise<DeleteResult> => {
      if (!one) return send<DeleteResult>("/api/photos/delete", "POST", { ids });
      await send(`/api/photos/${ids[0]}`, "DELETE");
      return { deleted: ids, failed: [] };
    },
    onSuccess: (r) => {
      for (const id of r.deleted) qc.removeQueries({ queryKey: ["photo", id] });
      // The timelines are the caller's: it takes them out of the one on screen.
      for (const k of ["photo-albums", "photo-album", "libraries"]) void qc.invalidateQueries({ queryKey: [k] });
      onDeleted(r);
    },
    onError: (e) => say(t("deleteFailed", { error: e.message }), false),
  });
  return (
    <>
      <LiquidConfirm
        open onOpenChange={(o) => !o && onClose()} busy={del.isPending} onConfirm={() => del.mutate()} confirmLabel={t("delete")}
        title={one ? t("deletePhoto") : t("deleteSelectedTitle", { count: ids.length })}
        description={one ? t("deletePhotoConfirm") : t("deleteSelectedConfirm", { count: ids.length })}
      />
      {notice}
    </>
  );
}

/** Makes an album, or renames one. */
export function AlbumName({ album, libraryId = null, onClose }: { album?: { id: string; name: string }; libraryId?: string | null; onClose: () => void }) {
  const t = useTranslations("photos");
  const qc = useQueryClient();
  const [notice, say] = useNotice();
  const libraries = usePhotoLibraries();
  const [name, setName] = useState(album?.name ?? "");
  const [picked, setPicked] = useState("");
  const own = libraryId ?? (libraries.length === 1 ? libraries[0].id : "");
  const lib = own || picked;
  const save = useMutation({
    mutationFn: () => (album ? send(`/api/photos/albums/${album.id}`, "PATCH", { name: name.trim() }) : send("/api/photos/albums", "POST", { name: name.trim(), libraryId: lib })),
    onSuccess: () => {
      if (album) void qc.invalidateQueries({ queryKey: ["photo-album", album.id] });
      void qc.invalidateQueries({ queryKey: ["photo-albums"] });
      onClose();
    },
    onError: () => say(t("actionFailed"), false),
  });
  const valid = !!name.trim() && (!!album || !!lib);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent showCloseButton={false} className="sm:max-w-[25rem]">
        <DialogHeader className="text-left">
          <DialogTitle>{album ? t("renameAlbum") : t("newAlbum")}</DialogTitle>
        </DialogHeader>
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (valid && !save.isPending) save.mutate();
          }}
        >
          <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder={t("albumNamePlaceholder")} aria-label={t("albumNamePlaceholder")} />
          {!album && !own && (
            <Select value={picked} onValueChange={setPicked}>
              <SelectTrigger className="w-full" aria-label={t("chooseLibrary")}>
                <SelectValue placeholder={t("chooseLibrary")} />
              </SelectTrigger>
              <SelectContent>
                {libraries.map((l) => (
                  <SelectItem key={l.id} value={l.id}>
                    {l.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <DialogFooter className="flex-row justify-end">
            <Button type="button" variant="ghost" onClick={onClose}>
              {t("cancel")}
            </Button>
            <Button type="submit" disabled={!valid || save.isPending}>
              {album ? t("save") : t("create")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
      {notice}
    </Dialog>
  );
}
