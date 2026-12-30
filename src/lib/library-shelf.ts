import fs from "fs";
import path from "path";

/** More pictures than a box shows: the home page leaves out titles it lists elsewhere. */
export const SHELF_PICTURES = 32;

/** The same path the lists answer, so a poster in the box is the very tile that lands on the wall. */
export const shelfPoster = (folder: string, file: string, mtime: number | null) => {
  const p = path.join(folder, file);
  return mtime ? `${p}|${mtime}` : p;
};

/** The cover uploaded for a library, if any. */
export function libraryCover(folder: string): string | null {
  const p = path.join(folder, "poster.jpg");
  try {
    return `${p}|${Math.floor(fs.statSync(p).mtimeMs)}`;
  } catch {
    return null;
  }
}
