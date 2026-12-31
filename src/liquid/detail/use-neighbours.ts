"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { KINDS } from "@/liquid/domains";
import { getStage, sceneHref, useLiquidStage } from "@/liquid/stage/liquid-stage";
import type { TitleKind } from "@/liquid/wall/items";
import type { Movie } from "./types";

interface Next {
  id: string;
  title: string;
  still: string | null;
  poster: string | null;
  rating: number | null;
}
type Pair = { prev: Next | null; next: Next | null };
type Row = { id: string; title: string; posterPath?: string | null; fanartPath?: string | null; personalRating?: number | null };

const PAGE = 500;
const none: Pair = { prev: null, next: null };

/** Newest first within the library: the order the wall has by default. */
async function defaultOrder(kind: TitleKind, id: string, libraryId: string | undefined): Promise<Pair> {
  const pick = (r?: Row): Next | null => (r ? { id: r.id, title: r.title, still: r.fanartPath ?? null, poster: r.posterPath ?? null, rating: r.personalRating ?? null } : null);
  let last: Row | undefined;
  for (let offset = 0; ; offset += PAGE) {
    const p = new URLSearchParams({ sort: "dateAdded", sortOrder: "desc", limit: String(PAGE), offset: String(offset) });
    if (libraryId) p.set("libraryId", libraryId);
    const r = await fetch(`${KINDS[kind].api}?${p}`);
    if (!r.ok) return none;
    const { items, hasMore } = (await r.json()) as { items: Row[]; hasMore?: boolean };
    const i = items.findIndex((m) => m.id === id);
    if (i >= 0) {
      let next: Row | undefined = items[i + 1];
      if (!next && hasMore) {
        p.set("offset", String(offset + PAGE));
        p.set("limit", "1");
        next = ((await (await fetch(`${KINDS[kind].api}?${p}`)).json()) as { items: Row[] }).items[0];
      }
      return { prev: pick(items[i - 1] ?? last), next: pick(next) };
    }
    if (!hasMore || !items.length) return none;
    last = items.at(-1);
  }
}

/** The films or shows left and right of this one: in the wall it came from, else in the library's default order. */
export function useNeighbours(kind: TitleKind, title: Pick<Movie, "id" | "mediaLibraryId"> | null, showTier: boolean) {
  const stage = useLiquidStage();
  const router = useRouter();
  const id = title?.id;
  const [wall, setWall] = useState<Pair | null>(null);

  // the engine is asked after the page is up; pages further down the wall may still be loading
  useEffect(() => {
    if (!id || stage.sceneId !== id) return;
    let tries = 0;
    let timer = 0;
    const read = () => {
      const n = stage.neighbours();
      const film = (i: typeof n.prev): Next | null => (i && i.kind === kind ? { id: i.id, title: i.title, still: i.still, poster: i.poster, rating: i.rating } : null);
      setWall({ prev: film(n.prev), next: film(n.next) });
      if ((!n.prev || !n.next) && tries++ < 3) timer = window.setTimeout(read, 500);
    };
    read();
    return () => clearTimeout(timer);
    // `stage` is a new object on every snapshot; its functions are stable
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, stage.sceneId]);

  const orphan = !!wall && !wall.prev && !wall.next;
  const libraryId = title?.mediaLibraryId;
  const { data: order } = useQuery({
    queryKey: [KINDS[kind].list, "order", libraryId ?? "", id],
    queryFn: () => defaultOrder(kind, id!, libraryId),
    enabled: !!id && !!libraryId && (orphan || stage.status === "unsupported"),
    staleTime: 5 * 60_000,
  });
  const pair = useMemo<Pair>(() => (orphan || !wall ? (order ?? none) : wall), [orphan, wall, order]);

  const step = useCallback(
    (dir: 1 | -1) => {
      const to = dir > 0 ? pair.next : pair.prev;
      if (!to) return false;
      const scene = { id: to.id, kind, still: to.still, poster: to.poster, rating: showTier ? to.rating : null };
      getStage().travel(scene, "slide", dir); // no-op without WebGL
      router.replace(sceneHref(scene));
      return true;
    },
    [kind, pair, router, showTier],
  );
  return { ...pair, step };
}
