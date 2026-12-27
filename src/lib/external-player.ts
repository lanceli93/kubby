import { fetchOk } from "@/components/shared/use-error-toast";
import type { UserPreferences } from "@/hooks/use-user-preferences";

const PLAYERS = ["IINA", "PotPlayer"];
const LOCAL = ["localhost", "127.0.0.1", "::1", "[::1]"];

/** The desktop player chosen in the preferences, whether or not it is switched on. */
export const chosenPlayer = (p: Partial<UserPreferences> | undefined): string | null => (PLAYERS.includes(p?.externalPlayerName ?? "") ? p!.externalPlayerName! : null);

/** The desktop player films go to; null = the built-in one. */
export const externalPlayer = (p: Partial<UserPreferences> | undefined): string | null => (p?.externalPlayerEnabled ? chosenPlayer(p) : null);

/**
 * Open a film in the desktop player. On the server itself the server starts it
 * with the file, elsewhere the browser hands over a stream address. Rejects when
 * the server could not start it.
 */
export async function launchExternal(player: string, mode: string | null | undefined, id: string, at: { disc?: number | null; t?: number } = {}): Promise<void> {
  const disc = at.disc ?? undefined;
  if (!LOCAL.includes(location.hostname) || mode === "stream") {
    const url = `${location.origin}/api/movies/${id}/stream${disc && disc > 1 ? `?disc=${disc}` : ""}`;
    location.href = player === "IINA"
      ? `iina://weblink?url=${encodeURIComponent(url)}${at.t ? `&start=${at.t}` : ""}`
      : `potplayer://${url}${at.t ? ` /seek=${Math.round(at.t)}` : ""}`;
    return;
  }
  await fetchOk(`/api/movies/${id}/play-external`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ disc, startSeconds: at.t }),
  });
}
