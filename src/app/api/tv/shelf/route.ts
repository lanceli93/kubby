import { NextResponse } from "next/server";
import { and, count, desc, eq, isNotNull } from "drizzle-orm";
import { db } from "@/lib/db";
import { mediaLibraries, tvShows } from "@/lib/db/schema";
import { parseFolderPaths } from "@/lib/folder-paths";
import { requireUser } from "@/lib/auth-guard";
import { libraryCover, SHELF_PICTURES, shelfPoster } from "@/lib/library-shelf";

// GET /api/tv/shelf — TV libraries with their newest posters, for the boxes on the TV home page
export async function GET() {
  const guard = await requireUser();
  if (guard instanceof NextResponse) return guard;
  try {
    const rows = db
      .select({ id: mediaLibraries.id, name: mediaLibraries.name, folderPath: mediaLibraries.folderPath })
      .from(mediaLibraries)
      .where(eq(mediaLibraries.type, "tvshow"))
      .all();
    return NextResponse.json(
      rows.map(({ id, name, folderPath }) => {
        const own = eq(tvShows.mediaLibraryId, id);
        const posters = db
          .select({ folder: tvShows.folderPath, file: tvShows.posterPath, mtime: tvShows.posterMtime })
          .from(tvShows)
          .where(and(own, isNotNull(tvShows.posterPath)))
          .orderBy(desc(tvShows.dateAdded))
          .limit(SHELF_PICTURES)
          .all();
        return {
          id, name,
          count: db.select({ n: count() }).from(tvShows).where(own).get()?.n ?? 0,
          posters: posters.map((p) => shelfPoster(p.folder, p.file!, p.mtime)),
          cover: libraryCover(parseFolderPaths(folderPath)[0] ?? folderPath),
        };
      }),
    );
  } catch (error) {
    console.error("TV shelf error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
