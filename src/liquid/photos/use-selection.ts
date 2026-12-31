"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { photosBetween, type Timeline } from "./timeline";
import type { PhotoItem, Scope } from "./types";

export interface Selection {
  on: boolean;
  items: ReadonlyMap<string, PhotoItem>;
  start: () => void;
  stop: () => void;
  toggle: (i: number, item: PhotoItem) => void;
  /** Everything between the last photo touched and this one. */
  extend: (i: number) => void;
  /** All of `from`…`from + count - 1`, or none of them if all are selected already. */
  block: (from: number, count: number) => void;
}

export function useSelection(scope: Scope, tl: Timeline | undefined): Selection {
  const qc = useQueryClient();
  const [on, setOn] = useState(false);
  const [items, setItems] = useState<ReadonlyMap<string, PhotoItem>>(new Map());
  const [last, setLast] = useState<number | null>(null);
  const stop = () => {
    setOn(false);
    setItems(new Map());
    setLast(null);
  };
  // another library or album: nothing of it is selected yet
  const where = `${scope.albumId}|${scope.libraryId}`;
  const [seen, setSeen] = useState(where);
  if (where !== seen) {
    setSeen(where);
    stop();
  }

  const between = async (a: number, b: number, flip: boolean) => {
    if (!tl) return;
    const list = await photosBetween(qc, scope, tl, a, b).catch(() => []);
    setItems((old) => {
      const next = new Map(old);
      const drop = flip && list.every((p) => old.has(p.id));
      for (const p of list) if (drop) next.delete(p.id); else next.set(p.id, p);
      return next;
    });
  };

  return {
    on,
    items,
    start: () => setOn(true),
    stop,
    toggle: (i, item) => {
      setOn(true);
      setLast(i);
      setItems((old) => {
        const next = new Map(old);
        if (!next.delete(item.id)) next.set(item.id, item);
        return next;
      });
    },
    extend: (i) => {
      setOn(true);
      void between(Math.min(last ?? i, i), Math.max(last ?? i, i), false);
      setLast(i);
    },
    block: (from, count) => {
      setOn(true);
      void between(from, from + count - 1, true);
    },
  };
}
