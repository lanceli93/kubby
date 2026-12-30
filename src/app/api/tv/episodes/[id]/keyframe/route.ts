import { NextRequest } from "next/server";
import { keyframeResponse } from "@/lib/playback/routes";
import { episodeFile } from "@/lib/playback/source";

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return keyframeResponse(request, () => episodeFile(id));
}
