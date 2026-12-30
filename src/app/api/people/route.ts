import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { sql } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { resolveDataPath } from "@/lib/paths";
import { tierCondition } from "@/lib/people-tier";

/** Build a cache-bust stamped path using a pre-stored mtime value (no filesystem I/O). */
const stampPath = (p: string | null, mtime?: number | null) => {
  if (!p) return null;
  return mtime ? `${p}|${mtime}` : p;
};

// GET /api/people
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const libraryId = searchParams.get("libraryId");
    const search = searchParams.get("search");
    const sort = searchParams.get("sort") || "name";
    const sortOrder = searchParams.get("sortOrder") || (sort === "name" ? "asc" : "desc");
    const typesParam = searchParams.get("types");
    const tagsParam = searchParams.get("tags");
    const filter = searchParams.get("filter");
    const sortDimension = searchParams.get("sortDimension");
    const limit = parseInt(searchParams.get("limit") || "200", 10);
    const offsetParam = searchParams.get("offset");
    const offset = offsetParam !== null ? parseInt(offsetParam, 10) : null;

    const session = await auth();
    const userId = session?.user?.id;

    // Build conditions using raw SQL strings with parameterized values
    const conditions: ReturnType<typeof sql>[] = [];
    if (libraryId) {
      conditions.push(sql`m.media_library_id = ${libraryId}`);
    }

    if (search) {
      conditions.push(sql`p.name LIKE ${"%" + search + "%"}`);
    }

    if (typesParam) {
      const types = typesParam.split(",").map((t) => t.trim()).filter(Boolean);
      if (types.length > 0) {
        const typeConds = types.map((t) => sql`p.type = ${t}`);
        conditions.push(sql`(${sql.join(typeConds, sql` OR `)})`);
      }
    }

    if (tagsParam) {
      const tags = tagsParam.split(",").map((t) => t.trim()).filter(Boolean);
      if (tags.length > 0) {
        const tagConds = tags.map((t) => sql`p.tags LIKE ${'%"' + t + '"%'}`);
        conditions.push(sql`(${sql.join(tagConds, sql` OR `)})`);
      }
    }

    const tier = tierCondition(searchParams.get("tier"), sql`upd.personal_rating`);
    if (tier) conditions.push(tier);

    if (filter === "favorites") {
      conditions.push(sql`upd.is_favorite = 1`);
    }

    const whereClause = conditions.length > 0
      ? sql`WHERE ${sql.join(conditions, sql` AND `)}`
      : sql``;

    // Sort clause
    let orderClause: ReturnType<typeof sql>;
    switch (sort) {
      case "personalRating":
        if (sortDimension) {
          const jsonPath = `$."${sortDimension}"`;
          orderClause = sortOrder === "asc"
            ? sql`ORDER BY COALESCE(json_extract(upd.dimension_ratings, ${jsonPath}), -1) ASC`
            : sql`ORDER BY COALESCE(json_extract(upd.dimension_ratings, ${jsonPath}), -1) DESC`;
        } else {
          orderClause = sortOrder === "asc"
            ? sql`ORDER BY COALESCE(upd.personal_rating, -1) ASC`
            : sql`ORDER BY COALESCE(upd.personal_rating, -1) DESC`;
        }
        break;
      case "dateAdded":
        orderClause = sortOrder === "asc"
          ? sql`ORDER BY p.date_added ASC`
          : sql`ORDER BY p.date_added DESC`;
        break;
      case "movieCount":
        orderClause = sortOrder === "asc"
          ? sql`ORDER BY movie_count ASC`
          : sql`ORDER BY movie_count DESC`;
        break;
      case "name":
      default:
        orderClause = sortOrder === "asc"
          ? sql`ORDER BY p.name ASC`
          : sql`ORDER BY p.name DESC`;
        break;
    }

    const userJoin = userId
      ? sql`LEFT JOIN user_person_data upd ON upd.person_id = p.id AND upd.user_id = ${userId}`
      : sql`LEFT JOIN user_person_data upd ON 0`;

    const pageLimit = offset !== null ? 100 : limit;
    const offsetValue = offset ?? 0;

    const results = db.all<{
      id: string;
      name: string;
      type: string;
      photo_path: string | null;
      photo_mtime: number | null;
      photo_blur: string | null;
      tags: string | null;
      date_added: string;
      personal_rating: number | null;
      is_favorite: number | null;
      movie_count: number;
    }>(sql`
      SELECT
        p.id,
        p.name,
        p.type,
        p.photo_path,
        p.photo_mtime,
        p.photo_blur,
        p.tags,
        p.date_added,
        upd.personal_rating,
        upd.is_favorite,
        COUNT(DISTINCT mp.movie_id) as movie_count
      FROM people p
      INNER JOIN movie_people mp ON mp.person_id = p.id
      INNER JOIN movies m ON m.id = mp.movie_id
      ${userJoin}
      ${whereClause}
      GROUP BY p.id
      ${orderClause}
      LIMIT ${pageLimit}
      OFFSET ${offsetValue}
    `);

    // Map to camelCase
    const filtered = results.map((r) => ({
      id: r.id,
      name: r.name,
      type: r.type,
      photoPath: stampPath(r.photo_path ? resolveDataPath(r.photo_path) : null, r.photo_mtime),
      photoBlur: r.photo_blur,
      tags: r.tags ? (() => { try { return JSON.parse(r.tags); } catch { return []; } })() : [],
      dateAdded: r.date_added,
      personalRating: r.personal_rating,
      isFavorite: !!r.is_favorite,
      movieCount: r.movie_count,
    }));

    if (offset !== null) {
      // Count query with same conditions
      const countResult = db.all<{ total: number }>(sql`
        SELECT COUNT(*) as total FROM (
          SELECT p.id
          FROM people p
          INNER JOIN movie_people mp ON mp.person_id = p.id
          INNER JOIN movies m ON m.id = mp.movie_id
          ${userJoin}
          ${whereClause}
          GROUP BY p.id
        )
      `);
      const totalCount = countResult[0]?.total ?? 0;

      return NextResponse.json({
        items: filtered,
        totalCount,
        offset: offsetValue,
        limit: pageLimit,
        hasMore: offsetValue + pageLimit < totalCount,
      });
    }

    return NextResponse.json(filtered);
  } catch (error) {
    console.error("List people error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
