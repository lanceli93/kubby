import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { tvPeople, tvShowPeople, tvShows } from "@/lib/db/schema";
import { requireUser } from "@/lib/auth-guard";

// GET /api/tv/people/filters?libraryId=xxx — kinds and tags of the people in TV shows (never the film tables)
export async function GET(request: NextRequest) {
  const guard = await requireUser();
  if (guard instanceof NextResponse) return guard;
  const libraryId = new URL(request.url).searchParams.get("libraryId");
  try {
    const rows = db
      .selectDistinct({ type: tvPeople.type, tags: tvPeople.tags })
      .from(tvPeople)
      .innerJoin(tvShowPeople, eq(tvShowPeople.personId, tvPeople.id))
      .innerJoin(tvShows, eq(tvShows.id, tvShowPeople.showId))
      .where(libraryId ? eq(tvShows.mediaLibraryId, libraryId) : undefined)
      .all();
    const tags = new Set<string>();
    for (const r of rows) {
      try {
        for (const t of JSON.parse(r.tags ?? "[]")) tags.add(t);
      } catch {
        // malformed JSON: no tags
      }
    }
    return NextResponse.json({ types: [...new Set(rows.map((r) => r.type))].sort(), tags: [...tags].sort((a, b) => a.localeCompare(b)) });
  } catch (error) {
    console.error("TV people filters error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
