import { NextRequest } from "next/server";
import { resolveEpisodeVideo } from "@/lib/subtitles";
import { subtitleList } from "@/lib/subtitles/routes";

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return subtitleList(() => resolveEpisodeVideo(id));
}
