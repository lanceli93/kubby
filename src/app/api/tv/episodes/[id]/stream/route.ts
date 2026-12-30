import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { tvEpisodes } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { serveFile } from "@/lib/serve-file";

// GET /api/tv/episodes/[id]/stream - Video file serving with Range Requests
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  try {
    const episode = db.select().from(tvEpisodes).where(eq(tvEpisodes.id, id)).get();
    if (!episode) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    const filePath = episode.filePath;

    return serveFile(request, filePath);
  } catch (error) {
    console.error("Stream error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
