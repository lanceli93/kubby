import { NextRequest } from "next/server";
import { resolveMovieVideo } from "@/lib/subtitles";
import { subtitleTrack } from "@/lib/subtitles/routes";

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string; trackId: string }> }) {
  const { id, trackId } = await params;
  return subtitleTrack(request, () => resolveMovieVideo(id, request.nextUrl.searchParams.get("disc")), trackId);
}
