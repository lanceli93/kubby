import { NextRequest, NextResponse } from "next/server";
import { v4 as uuidv4 } from "uuid";
import { db } from "@/lib/db";
import { photoAlbums, photoAlbumItems, photoItems, mediaLibraries } from "@/lib/db/schema";
import { desc, eq, sql } from "drizzle-orm";
import { requireUser } from "@/lib/auth-guard";

const ALBUM_PICTURES = 3;

// GET /api/photos/albums?libraryId=
// List albums (optionally scoped to one library) with member count, resolved
// cover item id and the first pictures ({ id, width, height }, cover first).
export async function GET(request: NextRequest) {
  const guard = await requireUser();
  if (guard instanceof NextResponse) return guard;

  try {
    const libraryId = request.nextUrl.searchParams.get("libraryId");

    const rows = db
      .select({
        id: photoAlbums.id,
        libraryId: photoAlbums.libraryId,
        name: photoAlbums.name,
        coverItemId: photoAlbums.coverItemId,
        sortOrder: photoAlbums.sortOrder,
        createdAt: photoAlbums.createdAt,
        itemCount: sql<number>`(SELECT COUNT(*) FROM photo_album_items WHERE album_id = "photo_albums"."id")`,
      })
      .from(photoAlbums)
      .where(libraryId ? eq(photoAlbums.libraryId, libraryId) : undefined)
      .orderBy(desc(photoAlbums.sortOrder), desc(photoAlbums.createdAt))
      .all();

    // The cover (chosen, if still a member, else the newest) and what stands
    // behind it on the album's card.
    const albums = rows.map((album) => {
      const members = db
        .select({ id: photoItems.id, width: photoItems.width, height: photoItems.height })
        .from(photoAlbumItems)
        .innerJoin(photoItems, eq(photoAlbumItems.itemId, photoItems.id))
        .where(eq(photoAlbumItems.albumId, album.id))
        .orderBy(desc(sql`${photoItems.id} = ${album.coverItemId ?? ""}`), desc(photoItems.takenAt), desc(photoItems.id))
        .limit(ALBUM_PICTURES)
        .all();
      return { ...album, coverItemId: members[0]?.id ?? null, pictures: members };
    });

    return NextResponse.json(albums);
  } catch (error) {
    console.error("List albums error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// POST /api/photos/albums  { name, libraryId }
// Creates an empty album in a photo library.
export async function POST(request: NextRequest) {
  const guard = await requireUser();
  if (guard instanceof NextResponse) return guard;

  try {
    const body = await request.json();
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const libraryId = typeof body.libraryId === "string" ? body.libraryId : "";

    if (!name || !libraryId) {
      return NextResponse.json({ error: "name and libraryId are required" }, { status: 400 });
    }

    const library = db
      .select({ id: mediaLibraries.id, type: mediaLibraries.type })
      .from(mediaLibraries)
      .where(eq(mediaLibraries.id, libraryId))
      .get();
    if (!library || library.type !== "photo") {
      return NextResponse.json({ error: "Not a photo library" }, { status: 400 });
    }

    const id = uuidv4();
    db.insert(photoAlbums).values({ id, libraryId, name }).run();

    return NextResponse.json({ id, libraryId, name, coverItemId: null, itemCount: 0 }, { status: 201 });
  } catch (error) {
    console.error("Create album error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
