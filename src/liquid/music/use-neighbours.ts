"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { KINDS } from "../domains";
import { getStage, sceneHref, sceneOf, useLiquidStage } from "../stage/liquid-stage";
import type { StageItem } from "../stage/types";
import { entryId, toItem, type WallEntry } from "../wall/items";
import { useItemText } from "../wall/use-item-text";
import { MUSIC } from "../wall/domain";
import { getJson, warmAlbum, warmArtist } from "./data";
import { albumEntry, artistEntry } from "./entries";
import type { AlbumRow, ArtistRow, Page } from "./types";

type Kind = "album" | "artist";
type Pair = { prev: StageItem | null; next: StageItem | null };
const NONE: Pair = { prev: null, next: null };

/** All of them in the order the wall has by itself. */
async function everything(kind: Kind): Promise<WallEntry[]> {
  const out: WallEntry[] = [];
  for (let more = true; more; ) {
    const p = await getJson<Page<AlbumRow | ArtistRow>>(`${KINDS[kind].api}?limit=200&offset=${out.length}`);
    out.push(...p.items.map((r) => (kind === "album" ? albumEntry(r as AlbumRow) : artistEntry(r as ArtistRow))));
    more = !!p.hasMore && p.items.length > 0;
  }
  return out;
}

/** What lies left and right: on the wall the page was opened from, else among all of them. */
export function useNeighbours(kind: Kind, id: string) {
  const stage = useLiquidStage();
  const router = useRouter();
  const client = useQueryClient();
  const text = useItemText(MUSIC);
  const [wall, setWall] = useState<Pair | null>(null);
  const { sceneId, neighbours, status } = stage;

  useEffect(() => {
    if (sceneId !== id) return;
    let tries = 0;
    let timer = 0;
    const read = () => {
      const n = neighbours();
      const own = (i: StageItem | null) => (i?.kind === kind ? i : null);
      setWall({ prev: own(n.prev), next: own(n.next) });
      if ((!n.prev || !n.next) && tries++ < 3) timer = window.setTimeout(read, 500); // that part of the wall may still be loading
    };
    read();
    return () => clearTimeout(timer);
  }, [kind, id, sceneId, neighbours]);

  const orphan = status === "unsupported" || (!!wall && !wall.prev && !wall.next);
  const { data: order } = useQuery({ queryKey: [KINDS[kind].list, "order"], queryFn: () => everything(kind), enabled: orphan, staleTime: 5 * 60_000 });
  const i = orphan && order ? order.findIndex((e) => entryId(e) === id) : -1;
  const near = (k: number) => (order?.[k] ? toItem(order[k], text, undefined, true) : null);
  const { prev, next } = i >= 0 ? { prev: near(i - 1), next: near(i + 1) } : (wall ?? NONE);

  // words are there at once when stepping
  const ids = [prev?.id, next?.id].filter(Boolean).join(",");
  useEffect(() => {
    if (!ids) return;
    const t = setTimeout(() => ids.split(",").forEach((n) => (kind === "album" ? warmAlbum : warmArtist)(client, n)), 500);
    return () => clearTimeout(t);
  }, [client, kind, ids]);

  const step = useCallback(
    (dir: 1 | -1) => {
      const to = dir > 0 ? next : prev;
      if (!to) return false;
      getStage().travel(sceneOf(to), "slide", dir);
      router.replace(sceneHref(to));
      return true;
    },
    [prev, next, router],
  );
  return { prev: prev?.title ?? null, next: next?.title ?? null, step };
}
