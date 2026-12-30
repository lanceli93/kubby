import type { UserPreferences } from "@/hooks/use-user-preferences";

export type DesktopPlayer = "PotPlayer" | "IINA";
/** Where a film is played: in this page, or in a program on the desktop. */
export type Player = "web" | DesktopPlayer;
type Prefs = Partial<UserPreferences> | undefined;

/** The system each one runs on, as the server names it. */
const SYSTEM: Record<DesktopPlayer, string> = { PotPlayer: "win32", IINA: "darwin" };
const LOCAL = ["localhost", "127.0.0.1", "::1", "[::1]"];

const known = (name: string | null | undefined): name is DesktopPlayer => !!name && name in SYSTEM;

/** The desktop player chosen before, whether or not films go there now. */
export const chosenPlayer = (p: Prefs): DesktopPlayer | null => (known(p?.externalPlayerName) ? p.externalPlayerName : null);

/** The desktop player films go to; null = the built-in one. */
export const externalPlayer = (p: Prefs): DesktopPlayer | null => (p?.externalPlayerEnabled ? chosenPlayer(p) : null);

/** The desktop player made for the visitor's system; null on phones, tablets and Linux. */
export function fittingPlayer(): DesktopPlayer | null {
  if (/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)) return null;
  const system = `${navigator.platform} ${navigator.userAgent}`;
  if (/Mac/i.test(system)) return navigator.maxTouchPoints > 1 ? null : "IINA"; // an iPad says it is a Mac
  return /Win/i.test(system) ? "PotPlayer" : null;
}

/** The page is open on the server itself, so the server can start the player with the file. */
export const canOpenFile = (player: DesktopPlayer, p: Prefs) => LOCAL.includes(location.hostname) && (!p?.serverPlatform || p.serverPlatform === SYSTEM[player]);

export type LaunchFailure = "player-missing" | "file-missing" | "silent" | "unknown";
export class LaunchError extends Error {
  constructor(readonly reason: LaunchFailure) {
    super(reason);
  }
}

/** How long a browser may take to hand over to the program, ms. */
const HANDOVER = 2500;

/**
 * Browsers don't tell whether anything answers a potplayer:// address. When it
 * does, a question or the player itself takes the focus from the page.
 */
function handOver(url: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const end = (ok: boolean) => {
      clearTimeout(timer);
      window.removeEventListener("blur", left);
      document.removeEventListener("visibilitychange", left);
      if (ok) resolve();
      else reject(new LaunchError("silent"));
    };
    const left = () => end(true);
    const timer = setTimeout(() => end(!document.hasFocus()), HANDOVER);
    window.addEventListener("blur", left);
    document.addEventListener("visibilitychange", left);
    location.href = url;
  });
}

/**
 * Open a film or an episode in a desktop player, the default or not. `api` is
 * its address: `/api/movies/<id>` or `/api/tv/episodes/<id>`. On the server itself the
 * server starts it with the file, elsewhere the browser hands over a stream
 * address. Rejects with a LaunchError.
 */
export async function launchExternal(player: DesktopPlayer, prefs: Prefs, api: string, at: { disc?: number | null; t?: number } = {}): Promise<void> {
  const disc = at.disc ?? undefined;
  if (prefs?.externalPlayerMode === "stream" || !canOpenFile(player, prefs)) {
    const url = `${location.origin}${api}/stream${disc && disc > 1 ? `?disc=${disc}` : ""}`;
    return handOver(
      player === "IINA"
        ? `iina://weblink?url=${encodeURIComponent(url)}${at.t ? `&start=${at.t}` : ""}`
        : `potplayer://${url}${at.t ? ` /seek=${Math.round(at.t)}` : ""}`,
    );
  }
  const res = await fetch(`${api}/play-external`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ player, disc, startSeconds: at.t }),
  }).catch(() => null);
  if (res?.ok) return;
  const code = await res?.json().then((b: { code?: LaunchFailure }) => b.code, () => undefined);
  throw new LaunchError(code ?? "unknown");
}
