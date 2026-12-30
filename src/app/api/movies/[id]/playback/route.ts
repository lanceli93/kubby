import { NextRequest } from "next/server";
import { sourceResponse } from "@/lib/playback/routes";
import { movieFile } from "@/lib/playback/source";

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return sourceResponse(request, () => movieFile(id, request.nextUrl.searchParams.get("disc")));
}
