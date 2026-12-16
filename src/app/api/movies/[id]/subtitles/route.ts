import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth-guard";
import { discoverSubtitles, resolveMovieVideo, toPublicTrack } from "@/lib/subtitles";

// GET /api/movies/[id]/subtitles?disc=N - External (sidecar) + embedded subtitle tracks
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const guard = await requireUser();
  if (guard instanceof NextResponse) return guard;

  const { id } = await params;
  try {
    const ctx = resolveMovieVideo(id, request.nextUrl.searchParams.get("disc"));
    if (!ctx) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    const tracks = await discoverSubtitles(ctx.movieId, ctx.videoPath, ctx.discNumber, ctx.singleVideoFolder);
    return NextResponse.json(tracks.map(toPublicTrack));
  } catch (error) {
    console.error("List subtitles error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
