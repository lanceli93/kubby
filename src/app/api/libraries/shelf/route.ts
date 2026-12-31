import { NextResponse } from "next/server";
import { and, count, desc, eq, isNotNull } from "drizzle-orm";
import { db } from "@/lib/db";
import { mediaLibraries, movies } from "@/lib/db/schema";
import { parseFolderPaths } from "@/lib/folder-paths";
import { requireUser } from "@/lib/auth-guard";
import { libraryCover, SHELF_PICTURES, shelfPoster } from "@/lib/library-shelf";

// GET /api/libraries/shelf — movie libraries with their newest posters, for the boxes on the home page
export async function GET() {
  const guard = await requireUser();
  if (guard instanceof NextResponse) return guard;
  try {
    const rows = db
      .select({ id: mediaLibraries.id, name: mediaLibraries.name, folderPath: mediaLibraries.folderPath })
      .from(mediaLibraries)
      .where(eq(mediaLibraries.type, "movie"))
      .all();
    return NextResponse.json(
      rows.map(({ id, name, folderPath }) => {
        const own = eq(movies.mediaLibraryId, id);
        const total = db.select({ n: count() }).from(movies).where(own).get()?.n ?? 0;
        // same order as /api/movies
        const posters = db
          .select({ folder: movies.folderPath, file: movies.posterPath, mtime: movies.posterMtime })
          .from(movies)
          .where(and(own, isNotNull(movies.posterPath)))
          .orderBy(desc(movies.dateAdded))
          .limit(SHELF_PICTURES)
          .all()
          .map((m) => shelfPoster(m.folder, m.file!, m.mtime));
        return { id, name, count: total, posters, cover: libraryCover(parseFolderPaths(folderPath)[0] ?? folderPath) };
      }),
    );
  } catch (error) {
    console.error("Library shelf error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
