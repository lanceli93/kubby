import { NextRequest, NextResponse } from "next/server";
import { execFile } from "child_process";
import { existsSync } from "fs";
import os from "os";
import { v4 as uuidv4 } from "uuid";
import { db } from "@/lib/db";
import { movies, movieDiscs, userPreferences, userMovieData } from "@/lib/db/schema";
import { eq, and, sql } from "drizzle-orm";
import { auth } from "@/lib/auth";

/** Players a request may name; anything else falls back to the saved one. */
const PLAYERS = ["PotPlayer", "IINA"];

/** Where they are installed when no path was saved. */
const POTPLAYER = [
  "C:\\Program Files\\PotPlayer\\PotPlayerMini64.exe",
  "C:\\Program Files\\DAUM\\PotPlayer\\PotPlayerMini64.exe",
  "C:\\Program Files (x86)\\DAUM\\PotPlayer\\PotPlayerMini.exe",
];

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id: movieId } = await params;
    const body = await request.json().catch(() => ({}));
    const discNumber = body.disc as number | undefined;
    const overrideStartSeconds = body.startSeconds as number | undefined;

    // Get user's external player config
    const prefs = db
      .select()
      .from(userPreferences)
      .where(eq(userPreferences.userId, session.user.id))
      .get();

    // A named player is opened just this once, whatever the default is. The
    // program path only ever comes from the preferences, and only for the
    // player it was saved for.
    const named = PLAYERS.includes(body.player) ? (body.player as string) : null;
    const saved = prefs?.externalPlayerName ?? null;
    const playerName = named ?? (prefs?.externalPlayerEnabled ? saved : null);
    const playerPath = playerName === saved ? (prefs?.externalPlayerPath ?? null) : null;

    if (!playerName) {
      return NextResponse.json(
        { error: "External player not configured" },
        { status: 400 }
      );
    }

    // Get movie file path
    let filePath: string | null = null;

    if (discNumber) {
      const disc = db
        .select()
        .from(movieDiscs)
        .where(
          and(
            eq(movieDiscs.movieId, movieId),
            eq(movieDiscs.discNumber, discNumber)
          )
        )
        .get();
      filePath = disc?.filePath ?? null;
    }

    if (!filePath) {
      const movie = db
        .select({ filePath: movies.filePath })
        .from(movies)
        .where(eq(movies.id, movieId))
        .get();
      filePath = movie?.filePath ?? null;
    }

    if (!filePath) {
      return NextResponse.json({ error: "Movie not found" }, { status: 404 });
    }

    // Validate file exists on disk
    if (!existsSync(filePath)) {
      return NextResponse.json(
        { error: "Media file not found on disk", code: "file-missing" },
        { status: 404 }
      );
    }

    // Get playback position
    const userData = db
      .select()
      .from(userMovieData)
      .where(
        and(
          eq(userMovieData.userId, session.user.id),
          eq(userMovieData.movieId, movieId)
        )
      )
      .get();

    const startSeconds = overrideStartSeconds ?? userData?.playbackPositionSeconds ?? 0;
    const platform = os.platform();

    // Build and execute launch command
    let cmd = "";
    try {
      if (platform === "darwin") {
        cmd = await launchMac(playerName, playerPath, filePath, startSeconds);
      } else if (platform === "win32") {
        cmd = await launchWindows(playerName, playerPath, filePath, startSeconds);
      } else {
        return NextResponse.json(
          { error: "Unsupported platform" },
          { status: 400 }
        );
      }
    } catch (launchError) {
      console.error("Failed to launch external player:", launchError);
      if ((launchError as NodeJS.ErrnoException).code === "ENOENT") {
        return NextResponse.json(
          { error: "External player not found", code: "player-missing" },
          { status: 404 }
        );
      }
      return NextResponse.json(
        { error: "Failed to launch external player" },
        { status: 500 }
      );
    }

    // Launch succeeded — count the play (the external player never reports
    // back, so the launch is the play). Position / isPlayed are left alone.
    // A bookkeeping failure must not turn a successful launch into an error.
    try {
      const now = new Date().toISOString();
      if (userData) {
        db.update(userMovieData)
          .set({
            playCount: sql`coalesce(${userMovieData.playCount}, 0) + 1`,
            lastPlayedAt: now,
          })
          .where(eq(userMovieData.id, userData.id))
          .run();
      } else {
        db.insert(userMovieData)
          .values({
            id: uuidv4(),
            userId: session.user.id,
            movieId,
            playbackPositionSeconds: 0,
            currentDisc: 1,
            playCount: 1,
            isPlayed: false,
            isFavorite: false,
            lastPlayedAt: now,
          })
          .run();
      }
    } catch (countError) {
      console.error("[play-external] failed to record play:", countError);
    }

    return NextResponse.json({
      success: true,
      startPosition: startSeconds,
      player: playerName,
      cmd,
    });
  } catch (error) {
    console.error("Play external error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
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
