import { NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import { and, count, desc, eq, isNotNull } from "drizzle-orm";
import { db } from "@/lib/db";
import { mediaLibraries, movies } from "@/lib/db/schema";
import { parseFolderPaths } from "@/lib/folder-paths";
import { requireUser } from "@/lib/auth-guard";

/** More than a box shows: the home page leaves out films it lists under "recently added". */
const PICTURES = 32;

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
        // same order and same paths as /api/movies, so a poster in the box is the very tile that lands on the wall
        const posters = db
          .select({ folder: movies.folderPath, file: movies.posterPath, mtime: movies.posterMtime })
          .from(movies)
          .where(and(own, isNotNull(movies.posterPath)))
          .orderBy(desc(movies.dateAdded))
          .limit(PICTURES)
          .all()
          .map((m) => {
            const p = path.join(m.folder, m.file!);
            return m.mtime ? `${p}|${m.mtime}` : p;
          });
        return { id, name, count: total, posters, cover: coverOf(parseFolderPaths(folderPath)[0] ?? folderPath) };
      }),
    );
  } catch (error) {
    console.error("Library shelf error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

/** The cover uploaded for a library, if any. */
function coverOf(folder: string): string | null {
  const p = path.join(folder, "poster.jpg");
  try {
    return `${p}|${Math.floor(fs.statSync(p).mtimeMs)}`;
  } catch {
    return null;
  }
}
