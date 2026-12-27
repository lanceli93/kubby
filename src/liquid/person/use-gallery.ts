"use client";

import { useCallback, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { fetchOk } from "@/components/shared/use-error-toast";
import { resolveImageSrc } from "@/lib/image-utils";

export interface Photo {
  filename: string;
  path: string;
}

const EXTENSIONS = /\.(jpe?g|png|webp|avif)$/i; // what the gallery API lists
const BATCH = 5; // files per request, to stay under the body limit

export function useGallery(personId: string, showError: (text: string) => void) {
  const t = useTranslations("person");
  const client = useQueryClient();
  const key = useMemo(() => ["person-gallery", personId], [personId]);
  const { data, isPending } = useQuery<{ images: Photo[] }>({
    queryKey: key,
    queryFn: () => fetchOk(`/api/people/${personId}/gallery`).then((r) => r.json()),
  });
  const [upload, setUpload] = useState<{ done: number; total: number } | null>(null);
  const [setting, setSetting] = useState<string | null>(null);
  const photos = useMemo(() => data?.images ?? [], [data]);
  const url = `/api/people/${personId}/gallery`;

  const patch = useCallback((fn: (p: Photo[]) => Photo[]) => client.setQueryData<{ images: Photo[] }>(key, (d) => ({ images: fn(d?.images ?? []) })), [client, key]);

  const add = async (files: Iterable<File>) => {
    const all = [...files];
    const list = all.filter((f) => EXTENSIONS.test(f.name));
    if (!list.length) {
      if (all.length) showError(t("noImagesChosen"));
      return;
    }
    let failed = false;
    setUpload({ done: 0, total: list.length });
    for (let i = 0; i < list.length; i += BATCH) {
      const form = new FormData();
      for (const f of list.slice(i, i + BATCH)) form.append("file", f);
      try {
        await fetchOk(url, { method: "POST", body: form });
      } catch {
        failed = true; // one bad file must not drop the rest
      }
      setUpload({ done: Math.min(i + BATCH, list.length), total: list.length });
    }
    if (failed) showError(t("galleryUploadFailed"));
    await client.invalidateQueries({ queryKey: key });
    setUpload(null);
  };

  const remove = async (filename: string) => {
    try {
      await fetchOk(url, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ filename }) });
      patch((p) => p.filter((x) => x.filename !== filename));
    } catch {
      showError(t("galleryDeleteFailed"));
    }
    void client.invalidateQueries({ queryKey: key });
  };

  const move = async (filename: string, to: number) => {
    const before = photos;
    const from = before.findIndex((p) => p.filename === filename);
    if (from < 0 || from === to) return;
    const next = [...before];
    next.splice(to, 0, ...next.splice(from, 1));
    patch(() => next);
    try {
      await fetchOk(url, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ order: next.map((p) => p.filename) }) });
    } catch {
      patch(() => before);
      showError(t("reorderFailed"));
    }
  };

  /** Copies the photo over the portrait or the backdrop (admins). */
  const applyAs = async (photo: Photo, type: "poster" | "fanart") => {
    setSetting(photo.filename);
    try {
      const blob = await (await fetchOk(resolveImageSrc(photo.path))).blob();
      const form = new FormData();
      form.append("file", new File([blob], photo.filename, { type: blob.type }));
      await fetchOk(`/api/people/${personId}/images?type=${type}`, { method: "POST", body: form });
      void client.invalidateQueries({ queryKey: ["person", personId] });
      if (type === "poster") void client.invalidateQueries({ queryKey: ["people"] });
      return true;
    } catch {
      showError(t("useAsFailed"));
      return false;
    } finally {
      setSetting(null);
    }
  };

  return { photos, loading: isPending, upload, setting, add, remove, move, applyAs };
}

export type Gallery = ReturnType<typeof useGallery>;
