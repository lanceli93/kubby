import { NextResponse } from "next/server";
import { and, count, desc, eq, isNotNull } from "drizzle-orm";
import { db } from "@/lib/db";
import { mediaLibraries, musicAlbums } from "@/lib/db/schema";
import { requireUser } from "@/lib/auth-guard";

/** As many covers as the choice of libraries fans out. */
const COVERS = 5;

// GET /api/music/shelf — music libraries with their newest covers, for the library choice on /music
export async function GET() {
  const guard = await requireUser();
  if (guard instanceof NextResponse) return guard;
  try {
    const rows = db.select({ id: mediaLibraries.id, name: mediaLibraries.name }).from(mediaLibraries).where(eq(mediaLibraries.type, "music")).all();
    return NextResponse.json(
      rows.map(({ id, name }) => {
        const own = eq(musicAlbums.libraryId, id);
        const covers = db
          .select({ path: musicAlbums.coverPath })
          .from(musicAlbums)
          .where(and(own, isNotNull(musicAlbums.coverPath)))
          .orderBy(desc(musicAlbums.dateAdded))
          .limit(COVERS)
          .all();
        return { id, name, count: db.select({ n: count() }).from(musicAlbums).where(own).get()?.n ?? 0, posters: covers.map((c) => c.path!), cover: null };
      }),
    );
  } catch (error) {
    console.error("Music shelf error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
