import { NextRequest, NextResponse } from "next/server";
import { desc } from "drizzle-orm";
import { db } from "@/lib/db";
import { photoItems } from "@/lib/db/schema";
import { requireUser } from "@/lib/auth-guard";
import { photoScope, TIMELINE_PAGE, toMonths, validTimeZone } from "@/lib/photos/timeline";

// GET /api/photos/months?libraryId=&albumId=&tz=Asia/Tokyo
// The whole timeline without the photos: months with the proportions of every
// photo (so the page knows its exact height and where each photo will be) and
// the cursors to load any stretch of it from GET /api/photos.
export async function GET(request: NextRequest) {
  const guard = await requireUser();
  if (guard instanceof NextResponse) return guard;

  try {
    const params = request.nextUrl.searchParams;
    const rows = db
      .select({ id: photoItems.id, takenAt: photoItems.takenAt, width: photoItems.width, height: photoItems.height })
      .from(photoItems)
      .where(photoScope(params))
      .orderBy(desc(photoItems.takenAt), desc(photoItems.id))
      .all();
    const months = toMonths(rows, validTimeZone(params.get("tz")));
    return NextResponse.json({ total: rows.length, pageSize: TIMELINE_PAGE, months });
  } catch (error) {
    console.error("Photo months error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
