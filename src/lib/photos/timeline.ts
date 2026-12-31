import { and, eq, inArray, type SQL } from "drizzle-orm";
import { db } from "@/lib/db";
import { photoAlbumItems, photoItems } from "@/lib/db/schema";

/** `libraryId` and `albumId` of a request: which photos a timeline is made of. */
export function photoScope(params: URLSearchParams): SQL | undefined {
  const libraryId = params.get("libraryId");
  const albumId = params.get("albumId");
  return and(
    libraryId ? eq(photoItems.libraryId, libraryId) : undefined,
    albumId
      ? inArray(photoItems.id, db.select({ id: photoAlbumItems.itemId }).from(photoAlbumItems).where(eq(photoAlbumItems.albumId, albumId)))
      : undefined,
  );
}

/** Photos per request of the timeline. A page never spans two months. */
export const TIMELINE_PAGE = 120;

export interface TimelineMonth {
  /** "2024-05" in the time zone of the viewer. */
  month: string;
  /** width / height of every photo × 100, newest first; 0 = unknown. */
  ratios: number[];
  /** `cursor` parameter for each run of TIMELINE_PAGE photos; "" = from the start. */
  pages: string[];
}

interface Row {
  id: string;
  takenAt: number | null;
  width: number | null;
  height: number | null;
}

/** Month of a moment and when that month began, for walking down sorted rows without formatting every one. */
function monthIn(timeZone: string | undefined) {
  const wall = new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" });
  const read = (ms: number) => {
    const p: Record<string, number> = {};
    for (const { type, value } of wall.formatToParts(ms)) p[type] = Number(value);
    return p;
  };
  const offset = (ms: number) => {
    const p = read(ms);
    return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ms / 1000) * 1000;
  };
  return (ms: number) => {
    const { year, month } = read(ms);
    const utc = Date.UTC(year, month - 1, 1);
    let since = utc - offset(utc);
    since = utc - offset(since); // once more: the clocks may have changed in between
    return { month: `${year}-${String(month).padStart(2, "0")}`, since };
  };
}

/** Splits photos, sorted newest first, into months with everything the page needs to know its own height. */
export function toMonths(rows: Row[], timeZone?: string): TimelineMonth[] {
  const monthOf = monthIn(timeZone);
  const months: TimelineMonth[] = [];
  let now: TimelineMonth | null = null;
  let since = Infinity;
  let cursor = "";
  for (const r of rows) {
    const t = r.takenAt ?? 0;
    if (!now || t < since) {
      const m = monthOf(t);
      since = m.since;
      now = { month: m.month, ratios: [], pages: [] };
      months.push(now);
    }
    if (now.ratios.length % TIMELINE_PAGE === 0) now.pages.push(cursor);
    now.ratios.push(r.width && r.height ? Math.round((r.width / r.height) * 100) : 0);
    cursor = `${r.takenAt}_${r.id}`;
  }
  return months;
}

export function validTimeZone(name: string | null): string | undefined {
  if (!name) return undefined;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: name });
    return name;
  } catch {
    return undefined;
  }
}
