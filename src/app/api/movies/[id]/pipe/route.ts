import { NextRequest } from "next/server";
import { pipeResponse } from "@/lib/playback/routes";
import { movieFile } from "@/lib/playback/source";

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return pipeResponse(request, () => movieFile(id, request.nextUrl.searchParams.get("disc")));
}
