"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { fetchOk } from "@/components/shared/use-error-toast";
import type { Episode, Show } from "./types";

const UNDO_MS = 6000;
/** Requests at once when a whole show is marked. */
const LANES = 6;

type State = Pick<Episode, "id" | "isPlayed" | "playbackPositionSeconds">;
type Change = { id: string; body: Partial<Pick<Episode, "isPlayed" | "playbackPositionSeconds" | "personalRating">> };

async function send(changes: Change[]) {
  const queue = [...changes];
  const lane = async () => {
    for (let c = queue.shift(); c; c = queue.shift())
      await fetchOk(`/api/tv/episodes/${c.id}/user-data`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(c.body) });
  };
  await Promise.all(Array.from({ length: LANES }, lane));
}

/** Watched marks and ratings of the episodes of one show: shown at once, corrected if saving fails. */
export function useEpisodeWrites(showId: string, onError: (text: string) => void) {
  const client = useQueryClient();
  const t = useTranslations("metadata");
  const show = useMemo(() => ["tv-show", showId], [showId]);
  const [done, setDone] = useState<{ on: boolean; before: State[] } | null>(null);
  const timer = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);

  const { mutate } = useMutation({
    mutationKey: ["tv-episodes", showId],
    mutationFn: async ({ changes, leave }: { changes: Change[]; leave?: boolean }) => {
      await send(changes);
      // marking counts as watching; a show set back to the start is not being watched
      if (leave) await fetchOk(`/api/tv/${showId}/user-data`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ leaveNextUp: true }) });
    },
    onMutate: async ({ changes }) => {
      await client.cancelQueries({ queryKey: show });
      const by = new Map(changes.map((c) => [c.id, c.body]));
      client.setQueryData<Show>(show, (s) =>
        s && { ...s, seasons: s.seasons.map((n) => ({ ...n, episodes: n.episodes.map((e) => (by.has(e.id) ? { ...e, ...by.get(e.id) } : e)) })) });
    },
    onError: () => onError(t("saveFailed")),
    onSettled: () => {
      // the last one in a row of quick clicks asks for the truth
      if (client.isMutating({ mutationKey: ["tv-episodes", showId] }) > 1) return;
      void client.invalidateQueries({ queryKey: show });
      void client.invalidateQueries({ queryKey: ["tv-next-up"] });
    },
  });

  const watched = useCallback(
    (list: readonly Episode[], on: boolean, all = false) => {
      const change = list.filter((e) => e.isPlayed !== on || e.playbackPositionSeconds > 0);
      if (!change.length) return;
      mutate({ changes: change.map((e) => ({ id: e.id, body: { isPlayed: on, playbackPositionSeconds: 0 } })), leave: all && !on });
      clearTimeout(timer.current);
      setDone(change.length > 1 ? { on, before: change.map(({ id, isPlayed, playbackPositionSeconds }) => ({ id, isPlayed, playbackPositionSeconds })) } : null);
      timer.current = window.setTimeout(() => setDone(null), UNDO_MS);
    },
    [mutate],
  );
  const undo = useCallback(() => {
    if (!done) return;
    clearTimeout(timer.current);
    setDone(null);
    mutate({ changes: done.before.map(({ id, ...body }) => ({ id, body })) });
  }, [done, mutate]);
  const rate = useCallback((e: Episode, personalRating: number | null) => mutate({ changes: [{ id: e.id, body: { personalRating } }] }), [mutate]);

  return {
    watched, rate, undo,
    /** Several were marked in one go, and it can still be taken back. */
    done: done && { on: done.on, count: done.before.length },
  };
}

export type EpisodeWrites = ReturnType<typeof useEpisodeWrites>;
