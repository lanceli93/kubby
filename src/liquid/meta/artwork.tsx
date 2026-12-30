"use client";

import { useEffect, useRef, useState, type DragEvent, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { ImagePlus, Loader2, Trash2, Upload } from "lucide-react";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { fetchOk } from "@/components/shared/use-error-toast";
import { resolveImageSrc } from "@/lib/image-utils";
import { cn } from "@/lib/utils";
import "./meta.css";

export type ArtKind = "poster" | "fanart";
export type ArtEntity = "movie" | "person" | "tvshow";

const API: Record<ArtEntity, string> = { movie: "/api/movies", person: "/api/people", tvshow: "/api/tv" };
const KEY: Record<ArtEntity, string> = { movie: "movie", person: "person", tvshow: "tv-show" };
const LIST: Record<ArtEntity, string> = { movie: "movies", person: "people", tvshow: "tv-shows" };

/** Upload and delete a poster or still. Both take effect at once. */
export function useArtwork(entity: ArtEntity, id: string) {
  const client = useQueryClient();
  const settle = async () => {
    await client.invalidateQueries({ queryKey: [KEY[entity], id] });
    // Walls and lists show the same pictures; photos also sit in film casts.
    void client.invalidateQueries({ queryKey: [LIST[entity]] });
    if (entity === "person") void client.invalidateQueries({ queryKey: ["movie"] });
  };
  return {
    upload: async (kind: ArtKind, file: File) => {
      const body = new FormData();
      body.append("file", file);
      await fetchOk(`${API[entity]}/${id}/images?type=${kind}`, { method: "POST", body });
      await settle();
    },
    remove: async (kind: ArtKind) => {
      await fetchOk(`${API[entity]}/${id}/images`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: kind }),
      });
      await settle();
    },
  };
}

const hasFiles = (e: DragEvent) => e.dataTransfer.types.includes("Files");

/**
 * A picture that is its own control: click or drop to replace, delete in the
 * corner. Remount it (key) when the record changes.
 */
export function ArtSlot({ kind, src, label, note, width, art, removable = true, className, onError }: {
  kind: ArtKind;
  /** Stamped path from the API. */
  src: string | null | undefined;
  label: string;
  note?: ReactNode;
  /** Requested pixel width. */
  width: number;
  art: ReturnType<typeof useArtwork>;
  /** False for a borrowed picture (a film still standing in for the person's). */
  removable?: boolean;
  className?: string;
  onError: (text: string) => void;
}) {
  const t = useTranslations("metaEdit");
  const tm = useTranslations("metadata");
  const input = useRef<HTMLInputElement>(null);
  const depth = useRef(0);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [broken, setBroken] = useState<string | null>(null);
  // The chosen file shows at once and stays until the server's copy arrives.
  const [local, setLocal] = useState<{ url: string; was: string | null | undefined } | null>(null);
  useEffect(() => () => void (local && URL.revokeObjectURL(local.url)), [local]);

  const url = local && local.was === src ? local.url : src && src !== broken ? resolveImageSrc(src, width) : null;

  const put = async (file: File | undefined) => {
    if (!file || busy) return;
    if (!file.type.startsWith("image/")) return onError(t("notAnImage"));
    setLocal({ url: URL.createObjectURL(file), was: src });
    setBusy(true);
    try {
      await art.upload(kind, file);
    } catch {
      setLocal(null);
      onError(tm("uploadFailed"));
    } finally {
      setBusy(false);
    }
  };
  const drop = async () => {
    setBusy(true);
    setLocal(null);
    try {
      await art.remove(kind);
    } catch {
      onError(tm("imageDeleteFailed"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className={cn("mt-art", className)}
      data-kind={kind}
      data-empty={!url || undefined}
      data-over={over || undefined}
      data-busy={busy || undefined}
      onDragEnter={(e) => {
        if (!hasFiles(e)) return;
        depth.current++;
        setOver(true);
      }}
      onDragLeave={(e) => {
        if (hasFiles(e) && --depth.current <= 0) setOver(false);
      }}
      onDragOver={(e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
      }}
      onDrop={(e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        e.stopPropagation();
        depth.current = 0;
        setOver(false);
        void put(e.dataTransfer.files[0]);
      }}
    >
      {url && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt={label} draggable={false} decoding="async" onError={() => !local && src && setBroken(src)} />
      )}
      <button type="button" className="mt-art-pick focus-ring" disabled={busy} onClick={() => input.current?.click()} aria-label={`${url && removable ? t("replace") : t("upload")} ${label}`}>
        {!url && (
          <span className="mt-art-blank">
            <ImagePlus />
            {t("addArt", { kind: label.toLowerCase() })}
          </span>
        )}
      </button>
      {url && (
        <div className="mt-art-bar">
          <span className="truncate">{note ?? label}</span>
          <button type="button" className="focus-ring" disabled={busy} onClick={() => input.current?.click()} title={removable ? t("replace") : t("upload")} aria-label={`${removable ? t("replace") : t("upload")} ${label}`}>
            <Upload />
          </button>
          {removable && (
            <button type="button" className="focus-ring" disabled={busy} onClick={() => setAsking(true)} title={tm("deleteImage")} aria-label={`${tm("deleteImage")} ${label}`}>
              <Trash2 />
            </button>
          )}
        </div>
      )}
      {over && <div className="mt-art-drop">{t("dropHere", { kind: label.toLowerCase() })}</div>}
      {busy && (
        <div className="mt-art-busy" role="status" aria-label={t("uploading")}>
          <Loader2 />
        </div>
      )}
      <input
        ref={input}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          void put(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      <ConfirmDialog open={asking} onOpenChange={setAsking} title={t("deleteArt", { kind: label.toLowerCase() })} description={tm("confirmDeleteImage")} onConfirm={() => void drop()} />
    </div>
  );
}
