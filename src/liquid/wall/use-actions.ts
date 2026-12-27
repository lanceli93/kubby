"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { fetchOk, useErrorToast } from "@/components/shared/use-error-toast";
import { useUserPreferences } from "@/hooks/use-user-preferences";
import { externalPlayer, launchExternal } from "@/lib/external-player";

type Kind = "movie" | "person";
const base = (k: Kind) => (k === "movie" ? "movies" : "people");

/** Every write the wall can do. Optimistic where a button shows state. */
export function useWallActions() {
  const client = useQueryClient();
  const t = useTranslations("metadata");
  const tm = useTranslations("movies");
  const router = useRouter();
  const { data: prefs } = useUserPreferences();
  const player = externalPlayer(prefs);
  const { showError, errorToast } = useErrorToast();

  /** Patch one row in every cached list, so the button and the wall answer at once. */
  const patch = (kind: Kind, id: string, change: Record<string, unknown>) => {
    const row = <T,>(v: T): T => (v && typeof v === "object" && (v as { id?: string }).id === id ? { ...v, ...change } : v);
    client.setQueriesData({ queryKey: [base(kind)] }, (old: unknown) => {
      if (Array.isArray(old)) return old.some((v) => v?.id === id) ? old.map(row) : old;
      const p = old as { items?: { id: string }[] } | undefined;
      return p && Array.isArray(p.items) && p.items.some((v) => v.id === id) ? { ...p, items: p.items.map(row) } : old;
    });
  };

  const userData = useMutation({
    mutationFn: ({ kind, id, body }: { kind: Kind; id: string; body: Record<string, unknown>; change?: Record<string, unknown> }) =>
      fetchOk(`/api/${base(kind)}/${id}/user-data`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
    onMutate: ({ kind, id, change }) => {
      if (change) patch(kind, id, change);
    },
    onError: () => showError(t("actionFailed")),
    onSettled: (_d, _e, { kind, id }) => {
      void client.invalidateQueries({ queryKey: [base(kind)] });
      void client.invalidateQueries({ queryKey: [kind, id] });
    },
  });

  const remove = useMutation({
    mutationFn: ({ kind, id, files }: { kind: Kind; id: string; files: boolean }) =>
      fetchOk(`/api/${base(kind)}/${id}${files ? "?deleteFiles=true" : ""}`, { method: "DELETE" }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ["movies"] });
      void client.invalidateQueries({ queryKey: ["people"] });
      void client.invalidateQueries({ queryKey: ["libraries"] });
    },
    onError: () => showError(t("deleteFailed")),
  });

  return {
    errorToast,
    /** Name of the desktop player films go to, or null. */
    player,
    play: (m: { id: string; currentDisc?: number; playbackPositionSeconds?: number | null }, resume: boolean) => {
      const disc = m.currentDisc && m.currentDisc > 1 ? m.currentDisc : null;
      if (player) launchExternal(player, prefs?.externalPlayerMode, m.id, { disc, t: resume ? (m.playbackPositionSeconds ?? undefined) : undefined }).catch(() => showError(tm("externalPlayerFailed")));
      else router.push(`/movies/${m.id}/play${disc ? `?disc=${disc}` : ""}`);
    },
    favorite: (kind: Kind, id: string, on: boolean) => userData.mutate({ kind, id, body: { isFavorite: on }, change: { isFavorite: on } }),
    watched: (id: string, on: boolean) => userData.mutate({ kind: "movie", id, body: { isPlayed: on }, change: { isWatched: on } }),
    rate: (kind: Kind, id: string, rating: number | null, dims?: Record<string, number> | null) =>
      userData.mutate({ kind, id, body: { personalRating: rating, dimensionRatings: dims }, change: { personalRating: rating } }),
    /** Clears the resume point, so the film leaves the row. */
    dismiss: (id: string) => {
      client.setQueryData(["movies", "continue-watching"], (old: { id: string }[] | undefined) => old?.filter((m) => m.id !== id));
      userData.mutate({ kind: "movie", id, body: { playbackPositionSeconds: 0, currentDisc: 1 } });
    },
    remove: (kind: Kind, id: string, files: boolean) => remove.mutate({ kind, id, files }),
  };
}

export type WallActions = ReturnType<typeof useWallActions>;
