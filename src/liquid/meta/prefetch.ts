"use client";

import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { resolveImageSrc } from "@/lib/image-utils";
import type { EditorNav } from "./editor-shell";

/** GET that rejects on an error status instead of handing the form an error body. */
export async function getRecord<T>(url: string): Promise<T> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
}

/** Loads the neighbours, pictures included, so stepping through a list is instant. */
export function useNeighbours<T>(nav: EditorNav | undefined, kind: "movie" | "person", pictures: (r: T) => [path: string | null | undefined, width: number][]) {
  const client = useQueryClient();
  const next = nav?.nextId;
  const prev = nav?.prevId;
  useEffect(() => {
    let live = true;
    for (const id of [next, prev]) {
      if (!id) continue;
      const queryKey = [kind, id];
      void client
        .prefetchQuery({ queryKey, queryFn: () => getRecord<T>(`/api/${kind === "movie" ? "movies" : "people"}/${id}`), staleTime: 30_000 })
        .then(() => {
          const r = client.getQueryData<T>(queryKey);
          if (live && r) for (const [path, w] of pictures(r)) if (path) new Image().src = resolveImageSrc(path, w);
        });
    }
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `pictures` is a constant mapping
  }, [client, kind, next, prev]);
}

/** onOpenAutoFocus: focus the dialog itself, so no control opens with a ring. */
export function focusPanel(e: Event) {
  e.preventDefault();
  (e.currentTarget as HTMLElement).focus({ preventScroll: true });
}

export const ART_WIDTH = { poster: 560, fanart: 640 } as const;

/** SQLite writes "2026-07-04 14:16:51" in UTC; other rows hold ISO strings. */
export const dbDate = (s: string) => new Date(s.includes("T") ? s : `${s.replace(" ", "T")}Z`);
