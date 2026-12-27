"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { fetchOk } from "@/components/shared/use-error-toast";
import { useIsMobile } from "@/hooks/use-mobile";
import { useUserPreferences, type UserPreferences } from "@/hooks/use-user-preferences";
import { canOpenFile, chosenPlayer, externalPlayer, fittingPlayer, type DesktopPlayer, type Player } from "@/lib/external-player";

const KEY = ["userPreferences"];
const still = () => () => {};

/** Which player films open in, what else there is, and how to change it. */
export function usePlayer() {
  const client = useQueryClient();
  const { data: prefs } = useUserPreferences();
  const narrow = useIsMobile();
  const system = useSyncExternalStore(still, fittingPlayer, () => null);
  const fits = narrow ? null : system;
  const chosen = chosenPlayer(prefs);
  const external = externalPlayer(prefs);

  const save = useCallback(
    async (change: Partial<UserPreferences>) => {
      await client.cancelQueries({ queryKey: KEY });
      const before = client.getQueryData<UserPreferences>(KEY);
      client.setQueryData<UserPreferences>(KEY, (p) => p && { ...p, ...change });
      try {
        await fetchOk("/api/settings/personal-metadata", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(change) });
      } catch (e) {
        client.setQueryData(KEY, before);
        throw e;
      } finally {
        void client.invalidateQueries({ queryKey: KEY });
      }
    },
    [client],
  );

  /** Make it the default. Rejects when it could not be saved. */
  const choose = useCallback(
    (player: Player) =>
      save(
        player === "web"
          ? { externalPlayerEnabled: false }
          : { externalPlayerEnabled: true, externalPlayerName: player, ...(player !== chosen && { externalPlayerPath: null }) }, // the saved path is the other program's
      ),
    [save, chosen],
  );
  const openAs = useCallback((externalPlayerMode: "local" | "stream") => save({ externalPlayerMode }), [save]);

  return useMemo(() => {
    const current: Player = external ?? "web";
    // the one that fits the system; another only when it was chosen before
    const desktop = [...new Set([fits, narrow ? external : chosen])].filter((p): p is DesktopPlayer => !!p);
    const file = !!external && canOpenFile(external, prefs);
    return {
      prefs, current, choose, openAs,
      players: ["web" as const, ...desktop] as Player[],
      /** The other one, for playing just once; null when there is none. */
      other: (external ? "web" : (desktop[0] ?? null)) as Player | null,
      /** The desktop player can be given the file itself. */
      file,
      mode: file && prefs?.externalPlayerMode !== "stream" ? ("local" as const) : ("stream" as const),
    };
  }, [prefs, external, chosen, fits, narrow, choose, openAs]);
}

export type PlayerChoice = ReturnType<typeof usePlayer>;
