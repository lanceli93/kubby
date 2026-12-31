import { NextRequest, NextResponse } from "next/server";
import { v4 as uuidv4 } from "uuid";
import { db } from "@/lib/db";
import { movies, movieDiscs, userMovieData } from "@/lib/db/schema";
import { eq, and, sql } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { openInPlayer } from "@/lib/launch-player";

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
    const opened = await openInPlayer(session.user.id, body.player, filePath, startSeconds);
    if (opened instanceof NextResponse) return opened;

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
      ...opened,
    });
  } catch (error) {
    console.error("Play external error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
