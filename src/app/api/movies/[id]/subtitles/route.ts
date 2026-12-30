import { NextRequest } from "next/server";
import { resolveMovieVideo } from "@/lib/subtitles";
import { subtitleList } from "@/lib/subtitles/routes";

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return subtitleList(() => resolveMovieVideo(id, request.nextUrl.searchParams.get("disc")));
}
