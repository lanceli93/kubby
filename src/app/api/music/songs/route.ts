import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { musicAlbumArtists, musicAlbums, musicArtists, musicTrackArtists, musicTracks, userTrackData } from "@/lib/db/schema";
import { and, asc, count, desc, eq, inArray, like, or, sql } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { albumTrackOrder, getTrackArtistNames } from "@/lib/music/queries";

// GET /api/music/songs?libraryId=&artistId=&sort=&sortOrder=&search=&offset=&limit=
// `search` looks at the title, the artists and the album. `artistId`: what they sing
// and everything on their albums; with sort=album in the order of their page.
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const libraryId = searchParams.get("libraryId");
    const search = searchParams.get("search");
    const artistId = searchParams.get("artistId");
    const sort = searchParams.get("sort") || "title";
    const sortOrder = searchParams.get("sortOrder") || (sort === "title" ? "asc" : "desc");
    const limit = Math.max(1, Math.min(200, parseInt(searchParams.get("limit") || "60", 10) || 60));
    const offset = Math.max(0, parseInt(searchParams.get("offset") || "0", 10) || 0);

    const session = await auth();
    const userId = session?.user?.id;

    const conditions = [];
    if (libraryId) conditions.push(eq(musicTracks.libraryId, libraryId));
    if (search) {
      const by = db
        .select({ id: musicTrackArtists.trackId })
        .from(musicTrackArtists)
        .innerJoin(musicArtists, eq(musicArtists.id, musicTrackArtists.artistId))
        .where(like(musicArtists.name, `%${search}%`));
      const on = db.select({ id: musicAlbums.id }).from(musicAlbums).where(like(musicAlbums.title, `%${search}%`));
      conditions.push(or(like(musicTracks.title, `%${search}%`), inArray(musicTracks.id, by), inArray(musicTracks.albumId, on)));
    }
    if (artistId) {
      const by = db.select({ id: musicTrackArtists.trackId }).from(musicTrackArtists).where(eq(musicTrackArtists.artistId, artistId));
      const on = db.select({ id: musicAlbumArtists.albumId }).from(musicAlbumArtists).where(eq(musicAlbumArtists.artistId, artistId));
      conditions.push(or(inArray(musicTracks.id, by), inArray(musicTracks.albumId, on)));
    }
    const where = conditions.length > 0 ? and(...conditions) : undefined;

    const orderFn = sortOrder === "asc" ? asc : desc;
    let orderClause;
    let ties = [asc(musicTracks.title), asc(musicTracks.id)]; // pages must not overlap when many share a date
    switch (sort) {
      case "album":
        orderClause = sql`${musicAlbums.year} IS NULL, ${musicAlbums.year} DESC, ${musicAlbums.title}`;
        ties = albumTrackOrder;
        break;
      case "dateAdded":
        orderClause = orderFn(musicTracks.dateAdded);
        break;
      case "duration":
        orderClause = orderFn(musicTracks.durationSeconds);
        break;
      case "title":
      default:
        orderClause = orderFn(sql`COALESCE(${musicTracks.sortTitle}, ${musicTracks.title})`);
        break;
    }

    const pageRows = db
      .select({
        id: musicTracks.id,
        title: musicTracks.title,
        durationSeconds: musicTracks.durationSeconds,
        albumId: musicTracks.albumId,
        trackNumber: musicTracks.trackNumber,
        discNumber: musicTracks.discNumber,
        albumTitle: musicAlbums.title,
        coverPath: musicAlbums.coverPath,
        coverBlur: musicAlbums.coverBlur,
        isFavorite: userTrackData.isFavorite,
      })
      .from(musicTracks)
      .leftJoin(musicAlbums, eq(musicAlbums.id, musicTracks.albumId))
      .leftJoin(
        userTrackData,
        and(
          eq(userTrackData.trackId, musicTracks.id),
          userId ? eq(userTrackData.userId, userId) : sql`0`
        )
      )
      .where(where)
      .orderBy(orderClause, ...ties)
      .limit(limit)
      .offset(offset)
      .all();

    const trackIds = pageRows.map((r) => r.id);
    const trackArtistNames = getTrackArtistNames(trackIds);
    const artistIds = new Map<string, string>(); // the first one, for "go to artist"
    if (trackIds.length > 0)
      for (const r of db.select().from(musicTrackArtists).where(inArray(musicTrackArtists.trackId, trackIds)).all())
        if (!artistIds.has(r.trackId)) artistIds.set(r.trackId, r.artistId);

    const items = pageRows.map((r) => ({
      id: r.id,
      title: r.title,
      durationSeconds: r.durationSeconds,
      artistName: trackArtistNames.get(r.id) ?? "",
      artistId: artistIds.get(r.id) ?? null,
      albumId: r.albumId,
      albumTitle: r.albumTitle,
      coverPath: r.coverPath,
      coverBlur: r.coverBlur,
      trackNumber: r.trackNumber,
      discNumber: r.discNumber,
      isFavorite: r.isFavorite ?? false,
    }));

    const [{ total: totalCount }] = db
      .select({ total: count() })
      .from(musicTracks)
      .where(where)
      .all();

    return NextResponse.json({
      items,
      totalCount,
      offset,
      limit,
      hasMore: offset + items.length < totalCount,
    });
  } catch (error) {
    console.error("List songs error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
