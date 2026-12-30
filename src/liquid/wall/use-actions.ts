"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { fetchOk, useErrorToast } from "@/components/shared/use-error-toast";
import type { Player } from "@/lib/external-player";
import { KINDS, type StageKind } from "../domains";
import { listen } from "../music/data";
import { useLaunch } from "../player/use-launch";
import { usePlayer } from "../player/use-player";
import { wallOf } from "./domain";
import { entryId, isTitle, type WallEntry } from "./items";
import { TILES } from "./kinds";

type Kind = StageKind;

/** Every write the wall can do. Optimistic where a button shows state. */
export function useWallActions() {
  const client = useQueryClient();
  const t = useTranslations("metadata");
  const tp = useTranslations("player");
  const router = useRouter();
  const { current, other } = usePlayer();
  const { launch, notice } = useLaunch();
  const { showError, errorToast } = useErrorToast();

  /** Patch one row in every cached list, so the button and the wall answer at once. */
  const patch = (kind: Kind, id: string, change: Record<string, unknown>) => {
    const row = <T,>(v: T): T => (v && typeof v === "object" && (v as { id?: string }).id === id ? { ...v, ...change } : v);
    client.setQueriesData({ queryKey: [KINDS[kind].list] }, (old: unknown) => {
      if (Array.isArray(old)) return old.some((v) => v?.id === id) ? old.map(row) : old;
      const p = old as { items?: { id: string }[] } | undefined;
      return p && Array.isArray(p.items) && p.items.some((v) => v.id === id) ? { ...p, items: p.items.map(row) } : old;
    });
  };

  /** The row of what is being watched; for films it is one of their lists already. */
  const refreshWatching = (kind: Kind) => {
    const { title, watching } = wallOf(kind);
    if (watching && kind === title && watching.key[0] !== KINDS[kind].list) void client.invalidateQueries({ queryKey: watching.key });
  };

  const userData = useMutation({
    mutationFn: ({ kind, id, body }: { kind: Kind; id: string; body: Record<string, unknown>; change?: Record<string, unknown> }) =>
      fetchOk(`${KINDS[kind].api}/${id}/user-data`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
    onMutate: ({ kind, id, change }) => {
      if (change) patch(kind, id, change);
    },
    onError: () => showError(t("actionFailed")),
    onSettled: (_d, _e, { kind, id }) => {
      void client.invalidateQueries({ queryKey: [KINDS[kind].list] });
      refreshWatching(kind);
      void client.invalidateQueries({ queryKey: [KINDS[kind].one, id] });
    },
  });

  const remove = useMutation({
    mutationFn: ({ kind, id, files }: { kind: Kind; id: string; files: boolean }) =>
      fetchOk(`${KINDS[kind].api}/${id}${files ? "?deleteFiles=true" : ""}`, { method: "DELETE" }),
    onSuccess: (_d, { kind }) => {
      // titles and people of a domain list each other
      for (const k of Object.values(KINDS)) if (k.domain === KINDS[kind].domain) void client.invalidateQueries({ queryKey: [k.list] });
      refreshWatching(kind);
      for (const key of wallOf(kind).also ?? []) void client.invalidateQueries({ queryKey: [key] });
      void client.invalidateQueries({ queryKey: ["libraries"] });
    },
    onError: () => showError(t("deleteFailed")),
  });

  return {
    /** What went wrong, or where the film was opened. Render it once. */
    errorToast: errorToast ?? notice,
    /** The player films open in. */
    player: current,
    /** The one to offer for just this once, or null. */
    other,
    launch,
    /** In the default player, or in the one named, just this once. */
    play: async (entry: WallEntry, player: Player = current) => {
      if (!isTitle(entry)) return;
      const { kind, section, movie } = entry;
      try {
        const it = await TILES[kind].play?.(movie, section === "continue");
        if (!it) return showError(tp("nothing"));
        const here = () => router.push(it.page);
        if (player === "web") here();
        else void launch(player, it.api, it.at, here);
      } catch {
        showError(t("actionFailed"));
      }
    },
    /** Its songs, in the music player. */
    listen: async (entry: WallEntry, shuffled = false) => {
      try {
        listen((await TILES[entry.kind].tracks?.(client, entryId(entry))) ?? [], 0, shuffled);
      } catch {
        showError(t("actionFailed"));
      }
    },
    favorite: (kind: Kind, id: string, on: boolean) => userData.mutate({ kind, id, body: { isFavorite: on }, change: { isFavorite: on } }),
    watched: (id: string, on: boolean) => userData.mutate({ kind: "movie", id, body: { isPlayed: on }, change: { isWatched: on } }),
    rate: (kind: Kind, id: string, rating: number | null, dims?: Record<string, number> | null) =>
      userData.mutate({ kind, id, body: { personalRating: rating, dimensionRatings: dims }, change: { personalRating: rating } }),
    /** Out of the row of what is being watched. */
    dismiss: (kind: Kind, id: string) => {
      const { watching } = wallOf(kind);
      if (!watching) return;
      const { key, read, leave } = watching;
      client.setQueryData(key, (old: unknown[] | undefined) => old?.filter((row) => read([row])[0].id !== id));
      userData.mutate({ kind, id, body: leave.body });
    },
    remove: (kind: Kind, id: string, files: boolean, done?: () => void) => remove.mutate({ kind, id, files }, { onSuccess: done }),
  };
}

export type WallActions = ReturnType<typeof useWallActions>;
