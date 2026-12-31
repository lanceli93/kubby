import { execFile } from "child_process";
import { existsSync } from "fs";
import os from "os";
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { userPreferences } from "@/lib/db/schema";

// Starting a desktop player on the server itself; films and episodes share it.

/** Players a request may name; anything else falls back to the saved one. */
const PLAYERS = ["PotPlayer", "IINA"];

/** Where they are installed when no path was saved. */
const POTPLAYER = [
  "C:\\Program Files\\PotPlayer\\PotPlayerMini64.exe",
  "C:\\Program Files\\DAUM\\PotPlayer\\PotPlayerMini64.exe",
  "C:\\Program Files (x86)\\DAUM\\PotPlayer\\PotPlayerMini.exe",
];

/**
 * Starts the player a request names, or the saved one, with this file. Answers
 * what was run, or the response that says why nothing was.
 */
export async function openInPlayer(userId: string, named: unknown, filePath: string, startSeconds: number): Promise<{ player: string; cmd: string } | NextResponse> {
  const prefs = db.select().from(userPreferences).where(eq(userPreferences.userId, userId)).get();
  // A named player is opened just this once, whatever the default is. The
  // program path only ever comes from the preferences, and only for the
  // player it was saved for.
  const once = PLAYERS.includes(named as string) ? (named as string) : null;
  const saved = prefs?.externalPlayerName ?? null;
  const player = once ?? (prefs?.externalPlayerEnabled ? saved : null);
  const program = player === saved ? (prefs?.externalPlayerPath ?? null) : null;
  if (!player) return NextResponse.json({ error: "External player not configured" }, { status: 400 });
  if (!existsSync(filePath)) return NextResponse.json({ error: "Media file not found on disk", code: "file-missing" }, { status: 404 });
  const start = { darwin: launchMac, win32: launchWindows }[os.platform() as string];
  if (!start) return NextResponse.json({ error: "Unsupported platform" }, { status: 400 });
  try {
    return { player, cmd: await start(player, program, filePath, startSeconds) };
  } catch (error) {
    console.error("Failed to launch external player:", error);
    return (error as NodeJS.ErrnoException).code === "ENOENT"
      ? NextResponse.json({ error: "External player not found", code: "player-missing" }, { status: 404 })
      : NextResponse.json({ error: "Failed to launch external player" }, { status: 500 });
  }
}

/**
 * Start the program and wait only until it runs (or could not be started), not
 * until it ends. Rejects with ENOENT when it is not installed.
 */
function launchPlayer(exe: string, args: string[]): Promise<string> {
  const cmd = `"${exe}" ${args.map((a) => `"${a}"`).join(" ")}`;
  console.log("[play-external] exec:", cmd);
  return new Promise((resolve, reject) => {
    const child = execFile(exe, args, (error) => {
      if (error) console.error("[play-external] player ended with:", error.message);
    });
    const slow = setTimeout(() => resolve(cmd), 2000);
    child.once("spawn", () => {
      clearTimeout(slow);
      resolve(cmd);
    });
    child.once("error", (error) => {
      clearTimeout(slow);
      reject(error);
    });
  });
}

/** `path` is the program from the preferences, or null for the usual places. */
function launchMac(
  playerName: string,
  playerPath: string | null,
  filePath: string,
  startSeconds: number
): Promise<string> {
  if (playerName === "IINA") {
    // IINA: use iina-cli which works whether IINA is already running or not
    const appPath = playerPath || "/Applications/IINA.app";
    const cli = appPath.replace(/\/?$/, "/Contents/MacOS/iina-cli");
    const args: string[] = [];
    if (startSeconds > 0) args.push(`--mpv-start=+${startSeconds}`);
    args.push(filePath);
    return launchPlayer(cli, args);
  } else {
    // Generic macOS player: use "open -a" to launch the app with the file
    const exe = playerPath || playerName;
    return launchPlayer("open", ["-a", exe, filePath]);
  }
}

/** Installed anywhere: its setup registers the potplayer:// address with the full path. */
async function findPotPlayer(): Promise<string> {
  const usual = POTPLAYER.find((p) => existsSync(p));
  if (usual) return usual;
  const entry = await new Promise<string>((resolve) =>
    execFile("reg", ["query", "HKCR\\potplayer\\shell\\open\\command", "/ve"], { timeout: 2000, windowsHide: true }, (error, out) => resolve(error ? "" : out)),
  );
  const found = entry.match(/REG_(?:EXPAND_)?SZ\s+"?(.+?\.exe)/i)?.[1];
  return found && existsSync(found) ? found : POTPLAYER[0];
}

async function launchWindows(
  playerName: string,
  playerPath: string | null,
  filePath: string,
  startSeconds: number
): Promise<string> {
  if (playerName === "PotPlayer") {
    const exe = playerPath || (await findPotPlayer());
    const args: string[] = [];
    if (startSeconds > 0) args.push(`/seek=${Math.round(startSeconds)}`);
    args.push(filePath);
    return launchPlayer(exe, args);
  } else if (playerName === "VLC") {
    const exe = playerPath || "C:\\Program Files\\VideoLAN\\VLC\\vlc.exe";
    const args: string[] = [];
    if (startSeconds > 0) args.push(`--start-time=${startSeconds}`);
    args.push(filePath);
    return launchPlayer(exe, args);
  } else {
    // Generic Windows player: just pass the file path
    const exe = playerPath || playerName;
    const args: string[] = [filePath];
    return launchPlayer(exe, args);
  }
}
