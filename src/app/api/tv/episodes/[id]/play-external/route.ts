import { NextRequest, NextResponse } from "next/server";
import { v4 as uuidv4 } from "uuid";
import { db } from "@/lib/db";
import { tvEpisodes, userEpisodeData } from "@/lib/db/schema";
import { eq, and, sql } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { openInPlayer } from "@/lib/launch-player";
import { touchShowLastPlayed } from "@/lib/tv/user-data";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id: episodeId } = await params;
    const body = await request.json().catch(() => ({}));
    const overrideStartSeconds = body.startSeconds as number | undefined;

    // Get episode file path
    const episode = db
      .select({ filePath: tvEpisodes.filePath })
      .from(tvEpisodes)
      .where(eq(tvEpisodes.id, episodeId))
      .get();
    const filePath = episode?.filePath ?? null;

    if (!filePath) {
      return NextResponse.json({ error: "Episode not found" }, { status: 404 });
    }

    // Get playback position
    const userData = db
      .select()
      .from(userEpisodeData)
      .where(
        and(
          eq(userEpisodeData.userId, session.user.id),
          eq(userEpisodeData.episodeId, episodeId)
        )
      )
      .get();

    const startSeconds = overrideStartSeconds ?? userData?.playbackPositionSeconds ?? 0;
    const opened = await openInPlayer(session.user.id, body.player, filePath, startSeconds);
    if (opened instanceof NextResponse) return opened;

    // Launch succeeded — count the play (the external player never reports
    // back, so the launch is the play). Position / isPlayed are left alone.
    // Also bump the parent show's lastPlayedAt (next-up ordering), same as
    // the in-app user-data save. A bookkeeping failure must not turn a
    // successful launch into an error.
    try {
      const now = new Date().toISOString();
      if (userData) {
        db.update(userEpisodeData)
          .set({
            playCount: sql`coalesce(${userEpisodeData.playCount}, 0) + 1`,
            lastPlayedAt: now,
          })
          .where(eq(userEpisodeData.id, userData.id))
          .run();
      } else {
        db.insert(userEpisodeData)
          .values({
            id: uuidv4(),
            userId: session.user.id,
            episodeId,
            playbackPositionSeconds: 0,
            playCount: 1,
            isPlayed: false,
            lastPlayedAt: now,
          })
          .run();
      }
      touchShowLastPlayed(session.user.id, episodeId, now);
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
