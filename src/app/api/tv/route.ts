import { NextRequest, NextResponse } from "next/server";
import path from "path";
import { db } from "@/lib/db";
import { tvShows, tvEpisodes, tvPeople, tvShowPeople, userEpisodeData, userTvShowData } from "@/lib/db/schema";
import { eq, desc, asc, like, sql, and, count, isNotNull, inArray, ne, type SQL } from "drizzle-orm";
import type { SQLiteColumn } from "drizzle-orm/sqlite-core";
import { auth } from "@/lib/auth";

/** Build a cache-bust stamped path using a pre-stored mtime value (no filesystem I/O). */
const stampPath = (p: string | null, mtime?: number | null) => {
  if (!p) return null;
  return mtime ? `${p}|${mtime}` : p;
};

const words = (s: string | null) => (s ? s.split(",").map((v) => v.trim()).filter(Boolean) : []);

/** A show matches ANY of these values in a column that holds a JSON array. */
const holdsAny = (column: SQLiteColumn, values: string[]) =>
  values.length ? [sql`(${sql.join(values.map((v) => like(column, `%"${v}"%`)), sql` OR `)})`] : [];

/** Title search. With `deep` it also covers the original title and everyone credited. */
const matches = (search: string, deep: boolean): SQL => {
  const q = `%${search}%`;
  if (!deep) return like(tvShows.title, q);
  return sql`(${tvShows.title} LIKE ${q} OR ${tvShows.originalTitle} LIKE ${q} OR EXISTS (
    SELECT 1 FROM ${tvShowPeople} INNER JOIN ${tvPeople} ON ${tvPeople.id} = ${tvShowPeople.personId}
    WHERE ${tvShowPeople.showId} = ${tvShows.id} AND ${tvPeople.name} LIKE ${q}))`;
};

/** Columns of a show in a list. */
const COLUMNS = {
  id: tvShows.id,
  title: tvShows.title,
  originalTitle: tvShows.originalTitle,
  sortName: tvShows.sortName,
  overview: tvShows.overview,
  tagline: tvShows.tagline,
  folderPath: tvShows.folderPath,
  posterPath: tvShows.posterPath,
  posterMtime: tvShows.posterMtime,
  posterBlur: tvShows.posterBlur,
  fanartPath: tvShows.fanartPath,
  fanartMtime: tvShows.fanartMtime,
  communityRating: tvShows.communityRating,
  officialRating: tvShows.officialRating,
  premiereDate: tvShows.premiereDate,
  year: tvShows.year,
  status: tvShows.status,
  genres: tvShows.genres,
  studios: tvShows.studios,
  country: tvShows.country,
  tmdbId: tvShows.tmdbId,
  imdbId: tvShows.imdbId,
  tvdbId: tvShows.tvdbId,
  seasonCount: tvShows.seasonCount,
  episodeCount: tvShows.episodeCount,
  tags: tvShows.tags,
  mediaLibraryId: tvShows.mediaLibraryId,
  dateAdded: tvShows.dateAdded,
  isFavorite: userTvShowData.isFavorite,
  personalRating: userTvShowData.personalRating,
};

/**
 * GET /api/tv — shows as a list, or as a page when `offset` is given.
 * libraryId, search (+ deep), genre(s), tag(s), years, studio, personId, exclude,
 * filter=favorites|recently-added|next-up, sort, sortOrder, sortDimension.
 */
export async function GET(request: NextRequest) {
  try {
    const { searchParams: q } = new URL(request.url);
    const filter = q.get("filter");
    const limitParam = q.get("limit");
    const limit = parseInt(limitParam || "100", 10);
    const offset = q.get("offset") !== null ? parseInt(q.get("offset")!, 10) : null;
    const personId = q.get("personId");
    const withLists = q.get("includeGenres") === "true";

    const session = await auth();
    const userId = session?.user?.id;

    // ── what is asked for; the same for every kind of list
    const conditions: SQL[] = [];
    const libraryId = q.get("libraryId");
    const search = q.get("search");
    const studio = q.get("studio");
    const exclude = q.get("exclude");
    const years = words(q.get("years")).map(Number).filter(Number.isInteger);
    if (libraryId) conditions.push(eq(tvShows.mediaLibraryId, libraryId));
    if (search) conditions.push(matches(search, q.get("deep") === "1"));
    if (studio) conditions.push(like(tvShows.studios, `%"${studio}"%`));
    if (exclude) conditions.push(ne(tvShows.id, exclude));
    if (years.length) conditions.push(inArray(tvShows.year, years));
    const genre = q.get("genre");
    const tag = q.get("tag");
    conditions.push(
      ...holdsAny(tvShows.genres, words(q.get("genres"))), ...holdsAny(tvShows.genres, genre ? [genre] : []),
      ...holdsAny(tvShows.tags, words(q.get("tags"))), ...holdsAny(tvShows.tags, tag ? [tag] : []),
    );

    if (filter === "next-up") return NextResponse.json(userId ? nextUp(userId, conditions, Math.min(limit, 20)) : []);
    if (filter === "favorites") conditions.push(userId ? eq(userTvShowData.isFavorite, true) : sql`0`);

    // ── order
    const recent = filter === "recently-added";
    const sort = recent ? "dateAdded" : q.get("sort") || (personId ? "releaseDate" : "dateAdded");
    const dir = q.get("sortOrder") === "asc" ? asc : desc;
    const dimension = q.get("sortDimension");
    const by = {
      title: tvShows.title,
      year: tvShows.year,
      releaseDate: tvShows.year,
      rating: tvShows.communityRating,
      episodeCount: tvShows.episodeCount,
      ageAtRelease: personId ? tvShowPeople.ageAtRelease : tvShows.year,
      personalRating: dimension
        ? sql`COALESCE(json_extract(${userTvShowData.dimensionRatings}, ${`$."${dimension}"`}), -1)`
        : userTvShowData.personalRating,
    }[sort] ?? tvShows.dateAdded;

    // Paged requests may ask for up to 500; without a limit they get 50.
    const size = recent ? Math.min(limit, 20) : offset === null ? limit : limitParam === null ? 50 : Math.max(1, Math.min(500, limit));

    const own = and(eq(userTvShowData.showId, tvShows.id), userId ? eq(userTvShowData.userId, userId) : sql`0`);
    const credited = and(eq(tvShowPeople.showId, tvShows.id), eq(tvShowPeople.personId, personId ?? ""));
    const where = conditions.length ? and(...conditions) : undefined;

    const list = db.select({ ...COLUMNS, role: personId ? tvShowPeople.role : sql<null>`NULL`, ageAtRelease: personId ? tvShowPeople.ageAtRelease : sql<null>`NULL` })
      .from(tvShows).leftJoin(userTvShowData, own).$dynamic();
    const rows = (personId ? list.innerJoin(tvShowPeople, credited) : list)
      .where(where).orderBy(dir(by), asc(tvShows.title), asc(tvShows.id)).limit(size).offset(offset ?? 0).all();

    const items = rows.map(({ role, ageAtRelease, ...r }) => ({
      ...r,
      posterPath: stampPath(r.posterPath ? path.join(r.folderPath, r.posterPath) : null, r.posterMtime),
      fanartPath: stampPath(r.fanartPath ? path.join(r.folderPath, r.fanartPath) : null, r.fanartMtime),
      isFavorite: r.isFavorite ?? false,
      ...(withLists && { genres: r.genres ? JSON.parse(r.genres) : [], tags: r.tags ? JSON.parse(r.tags) : [] }),
      ...(personId && { role, ageAtRelease }),
    }));
    if (offset === null) return NextResponse.json(items);

    const counted = db.select({ total: count() }).from(tvShows).leftJoin(userTvShowData, own).$dynamic();
    const totalCount = (personId ? counted.innerJoin(tvShowPeople, credited) : counted).where(where).get()?.total ?? 0;
    return NextResponse.json({ items, totalCount, offset, limit: size, hasMore: offset + size < totalCount });
  } catch (error) {
    console.error("List tv shows error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

/**
 * One episode for every show that is being watched, the latest first: the one
 * that was left half-way, else the first unwatched one. Finished shows drop out.
 */
function nextUp(userId: string, conditions: SQL[], limit: number) {
  const shows = db
    .select({
      showId: tvShows.id,
      showTitle: tvShows.title,
      posterPath: tvShows.posterPath,
      posterMtime: tvShows.posterMtime,
      posterBlur: tvShows.posterBlur,
      fanartPath: tvShows.fanartPath,
      fanartMtime: tvShows.fanartMtime,
      folderPath: tvShows.folderPath,
      isFavorite: userTvShowData.isFavorite,
      personalRating: userTvShowData.personalRating,
    })
    .from(userTvShowData)
    .innerJoin(tvShows, eq(userTvShowData.showId, tvShows.id))
    // the row also exists for shows that were only rated or marked as favourites
    .where(and(eq(userTvShowData.userId, userId), isNotNull(userTvShowData.lastPlayedAt), ...conditions))
    .orderBy(desc(userTvShowData.lastPlayedAt))
    .all();

  const out: unknown[] = [];
  for (const show of shows) {
    if (out.length >= limit) break;
    const episodes = db
      .select({
        episodeId: tvEpisodes.id,
        seasonNumber: tvEpisodes.seasonNumber,
        episodeNumber: tvEpisodes.episodeNumber,
        episodeTitle: tvEpisodes.title,
        stillPath: tvEpisodes.stillPath,
        stillMtime: tvEpisodes.stillMtime,
        stillBlur: tvEpisodes.stillBlur,
        runtimeSeconds: tvEpisodes.runtimeSeconds,
        runtimeMinutes: tvEpisodes.runtimeMinutes,
        playbackPositionSeconds: userEpisodeData.playbackPositionSeconds,
        isPlayed: userEpisodeData.isPlayed,
      })
      .from(tvEpisodes)
      .leftJoin(userEpisodeData, and(eq(userEpisodeData.episodeId, tvEpisodes.id), eq(userEpisodeData.userId, userId)))
      .where(eq(tvEpisodes.showId, show.showId))
      .orderBy(asc(tvEpisodes.seasonNumber), asc(tvEpisodes.episodeNumber))
      .all();
    // specials come last: they are extras, not where a show starts
    const main = [...episodes.filter((e) => e.seasonNumber > 0), ...episodes.filter((e) => e.seasonNumber === 0)];
    const pick = main.find((e) => (e.playbackPositionSeconds ?? 0) > 0 && !e.isPlayed) ?? main.find((e) => !e.isPlayed);
    if (!pick) continue;

    const runtimeSeconds = pick.runtimeSeconds || (pick.runtimeMinutes ? pick.runtimeMinutes * 60 : 0);
    const position = pick.playbackPositionSeconds ?? 0;
    out.push({
      showId: show.showId,
      showTitle: show.showTitle,
      showPosterPath: stampPath(show.posterPath ? path.join(show.folderPath, show.posterPath) : null, show.posterMtime),
      posterBlur: show.posterBlur,
      fanartPath: stampPath(show.fanartPath ? path.join(show.folderPath, show.fanartPath) : null, show.fanartMtime),
      isFavorite: show.isFavorite ?? false,
      personalRating: show.personalRating,
      episodeId: pick.episodeId,
      seasonNumber: pick.seasonNumber,
      episodeNumber: pick.episodeNumber,
      episodeTitle: pick.episodeTitle,
      stillPath: stampPath(pick.stillPath ? path.join(show.folderPath, pick.stillPath) : null, pick.stillMtime),
      stillBlur: pick.stillBlur,
      playbackPositionSeconds: position,
      runtimeSeconds,
      progress: runtimeSeconds && position ? Math.min(100, Math.round((position / runtimeSeconds) * 100)) : 0,
    });
  }
  return out;
}
