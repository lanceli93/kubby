import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { movies, movieDiscs } from "@/lib/db/schema";
import { eq, and } from "drizzle-orm";
import { serveFile } from "@/lib/serve-file";

// GET /api/movies/[id]/stream - Video file serving with Range Requests
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  try {
    const movie = db.select().from(movies).where(eq(movies.id, id)).get();
    if (!movie) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    // Support ?disc=N for multi-disc movies
    const discParam = request.nextUrl.searchParams.get("disc");
    const discNumber = discParam ? parseInt(discParam, 10) : 1;
    let filePath = movie.filePath;
    if (discNumber > 1) {
      const disc = db
        .select()
        .from(movieDiscs)
        .where(and(eq(movieDiscs.movieId, id), eq(movieDiscs.discNumber, discNumber)))
        .get();
      if (disc) {
        filePath = disc.filePath;
      }
    }

    return serveFile(request, filePath);
  } catch (error) {
    console.error("Stream error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
