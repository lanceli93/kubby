import { sql, type SQL } from "drizzle-orm";

const RANGES: Record<string, [number, number]> = { SSS: [9.5, 99], SS: [9, 9.5], S: [8.5, 9], A: [8, 8.5], B: [7, 8], C: [6, 7], D: [5, 6], E: [0.0001, 5] };

/** `tier=S,A,unrated` as a condition on a rating column; null without a tier parameter. */
export function tierCondition(param: string | null, rating: SQL): SQL | null {
  if (!param) return null;
  const parts = param.split(",").map((t) => t.trim()).flatMap((t) =>
    t === "unrated" ? [sql`(${rating} IS NULL OR ${rating} <= 0)`] : RANGES[t] ? [sql`(${rating} >= ${RANGES[t][0]} AND ${rating} < ${RANGES[t][1]})`] : [],
  );
  return parts.length ? sql`(${sql.join(parts, sql` OR `)})` : sql`0`; // only unknown names: nothing matches
}
