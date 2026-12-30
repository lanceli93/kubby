import { NextRequest } from "next/server";
import { resolveEpisodeVideo } from "@/lib/subtitles";
import { subtitleFonts } from "@/lib/subtitles/routes";

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return subtitleFonts(request, () => resolveEpisodeVideo(id));
}
