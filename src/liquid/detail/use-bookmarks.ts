"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { fetchOk } from "@/components/shared/use-error-toast";
import type { Bookmark } from "./types";

const UNDO_MS = 6000;
const NONE: Bookmark[] = [];

export type BookmarkEdit = { iconType: string; tags: string[]; note: string };

/**
 * My bookmarks of one film. Deleting hides at once and really deletes when the
 * undo time is over, or when the page goes away.
 */
export function useBookmarks(movieId: string, onError: (text: string) => void) {
  const client = useQueryClient();
  const tm = useTranslations("metadata");
  const key = useMemo(() => ["movie-bookmarks", movieId], [movieId]);
  const { data, isSuccess } = useQuery<Bookmark[]>({
    queryKey: key,
    queryFn: async () => {
      const r = await fetch(`/api/movies/${movieId}/bookmarks`);
      if (!r.ok) throw new Error("bookmarks");
      return r.json();
    },
  });
  const [removed, setRemoved] = useState<Bookmark | null>(null);
  const pending = useRef<{ id: string; timer: number } | null>(null);

  const drop = useCallback(
    (id: string) => client.setQueryData<Bookmark[]>(key, (l) => l?.filter((b) => b.id !== id)),
    [client, key],
  );
  const commit = useCallback(() => {
    const p = pending.current;
    if (!p) return;
    clearTimeout(p.timer);
    pending.current = null;
    drop(p.id);
    setRemoved(null);
    fetchOk(`/api/movies/${movieId}/bookmarks/${p.id}`, { method: "DELETE", keepalive: true })
      .catch(() => {
        onError(tm("deleteFailed"));
        void client.invalidateQueries({ queryKey: key });
      });
  }, [client, drop, key, movieId, onError, tm]);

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
    (b: Bookmark) => {
      commit(); // one undo at a time
      pending.current = { id: b.id, timer: window.setTimeout(() => last.current(), UNDO_MS) };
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
    mutationFn: ({ id, edit }: { id: string; edit: BookmarkEdit }) =>
      fetchOk(`/api/movies/${movieId}/bookmarks/${id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(edit) }),
    onMutate: ({ id, edit }) => {
      client.setQueryData<Bookmark[]>(key, (l) => l?.map((b) => (b.id === id ? { ...b, ...edit } : b)));
    },
    onError: () => onError(tm("saveFailed")),
    onSettled: () => void client.invalidateQueries({ queryKey: key }),
  });

  const bookmarks = useMemo(() => {
    const l = (data ?? NONE).filter((b) => b.id !== removed?.id);
    return l.sort((a, b) => (a.discNumber ?? 1) - (b.discNumber ?? 1) || a.timestampSeconds - b.timestampSeconds);
  }, [data, removed]);
  return { bookmarks, loaded: isSuccess, removed, remove, undo, save: (id: string, edit: BookmarkEdit) => save.mutate({ id, edit }) };
}
