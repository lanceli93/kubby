"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { fetchOk } from "@/components/shared/use-error-toast";
import type { Bookmark } from "./types";

const UNDO_MS = 6000;

export type BookmarkEdit = { iconType: string; tags: string[]; note: string };

/** Where bookmarks come from and where each one is changed. Keep it stable. */
export interface BookmarkSource<B extends Bookmark> {
  /** Query key of the list. */
  key: readonly string[];
  list: string;
  one: (b: B) => string;
  order: (a: B, b: B) => number;
}

export const filmBookmarks = (movieId: string): BookmarkSource<Bookmark> => ({
  key: ["movie-bookmarks", movieId],
  list: `/api/movies/${movieId}/bookmarks`,
  one: (b) => `/api/movies/${movieId}/bookmarks/${b.id}`,
  order: (a, b) => (a.discNumber ?? 1) - (b.discNumber ?? 1) || a.timestampSeconds - b.timestampSeconds,
});

/**
 * My bookmarks of one film or show. Deleting hides at once and really deletes
 * when the undo time is over, or when the page goes away.
 */
export function useBookmarks<B extends Bookmark>(source: BookmarkSource<B>, onError: (text: string) => void) {
  const client = useQueryClient();
  const tm = useTranslations("metadata");
  const { key, one } = source;
  const { data, isSuccess } = useQuery<B[]>({
    queryKey: key,
    queryFn: async () => {
      const r = await fetch(source.list);
      if (!r.ok) throw new Error("bookmarks");
      return r.json();
    },
  });
  const [removed, setRemoved] = useState<B | null>(null);
  const pending = useRef<{ mark: B; timer: number } | null>(null);

  const drop = useCallback(
    (id: string) => client.setQueryData<B[]>(key, (l) => l?.filter((b) => b.id !== id)),
    [client, key],
  );
  const commit = useCallback(() => {
    const p = pending.current;
    if (!p) return;
    clearTimeout(p.timer);
    pending.current = null;
    drop(p.mark.id);
    setRemoved(null);
    fetchOk(one(p.mark), { method: "DELETE", keepalive: true })
      .catch(() => {
        onError(tm("deleteFailed"));
        void client.invalidateQueries({ queryKey: key });
      });
  }, [client, drop, key, one, onError, tm]);

  // leaving the page or closing the tab ends the undo time
  const last = useRef(commit);
  useEffect(() => {
    last.current = commit;
  }, [commit]);
  useEffect(() => {
    const go = () => last.current();
    window.addEventListener("pagehide", go);
    return () => {
      window.removeEventListener("pagehide", go);
      go();
    };
  }, []);

  const remove = useCallback(
    (b: B) => {
      commit(); // one undo at a time
      pending.current = { mark: b, timer: window.setTimeout(() => last.current(), UNDO_MS) };
      setRemoved(b);
    },
    [commit],
  );
  const undo = useCallback(() => {
    if (pending.current) clearTimeout(pending.current.timer);
    pending.current = null;
    setRemoved(null);
  }, []);

  const save = useMutation({
    mutationFn: ({ mark, edit }: { mark: B; edit: BookmarkEdit }) =>
      fetchOk(one(mark), { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(edit) }),
    onMutate: ({ mark, edit }) => {
      client.setQueryData<B[]>(key, (l) => l?.map((b) => (b.id === mark.id ? { ...b, ...edit } : b)));
    },
    onError: () => onError(tm("saveFailed")),
    onSettled: () => void client.invalidateQueries({ queryKey: key }),
  });

  const { order } = source;
  const bookmarks = useMemo(() => (data ?? []).filter((b) => b.id !== removed?.id).sort(order), [data, removed, order]);
  return { bookmarks, loaded: isSuccess, removed, remove, undo, save: (mark: B, edit: BookmarkEdit) => save.mutate({ mark, edit }) };
}
