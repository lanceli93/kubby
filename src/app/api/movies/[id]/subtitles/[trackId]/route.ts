import { NextRequest, NextResponse } from "next/server";
import fs from "fs/promises";
import { requireUser } from "@/lib/auth-guard";
import { discoverSubtitles, getSubtitleVttPath, resolveMovieVideo } from "@/lib/subtitles";

// GET /api/movies/[id]/subtitles/[trackId]?disc=N - One track as WebVTT.
// The track is re-discovered server-side by id; no path ever comes from the client.
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; trackId: string }> }
) {
  const guard = await requireUser();
  if (guard instanceof NextResponse) return guard;

  const { id, trackId } = await params;
  try {
    const ctx = resolveMovieVideo(id, request.nextUrl.searchParams.get("disc"));
    if (!ctx) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    const tracks = await discoverSubtitles(ctx.movieId, ctx.videoPath, ctx.discNumber, ctx.singleVideoFolder);
    const track = tracks.find((t) => t.id === trackId);
    if (!track) {
      return NextResponse.json({ error: "Subtitle track not found" }, { status: 404 });
    }
    if (!track.supported) {
      return NextResponse.json({ error: "Image-based subtitles are not supported" }, { status: 415 });
    }

    const vttPath = await getSubtitleVttPath(ctx.movieId, ctx.discNumber, ctx.videoPath, track);
    const body = await fs.readFile(vttPath);
    return new Response(body, {
      headers: {
        "Content-Type": "text/vtt; charset=utf-8",
        "Content-Length": String(body.length),
        "Cache-Control": "private, max-age=3600",
      },
    });
  } catch (error) {
    console.error("Get subtitle error:", error);
    return NextResponse.json({ error: "Subtitle conversion failed" }, { status: 500 });
  }
}
