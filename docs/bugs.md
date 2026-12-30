# Bugs

Bugs found in day-to-day use. Remove an entry once it's fixed; git history is the record.

Each entry: symptom → root cause → affected code → suggested fix.

---

## Photos scanned before the EXIF fix keep wrong dates and no camera/GPS data
- **Symptom**: timeline sorts by file modification time instead of capture time; the info panel has no camera, GPS or EXIF. A rescan does not help.
- **Root cause**: exifr could not load `fs` once bundled by Turbopack, so every photo was stored without EXIF. Reading is fixed, but the incremental scan skips files whose mtime and size are unchanged.
- **Affected code**: `scanPhotoLibrary()` in `src/lib/scanner/photo-scanner.ts` (the "unchanged" check).
- **Suggested fix**: a one-time pass on the next scan (remembered per library) that re-reads EXIF for unchanged images with no `camera_model` and no `exif_json`, updating only the EXIF columns and `taken_at`. Do not suggest `touch` as a workaround: it destroys the date of photos without EXIF.

## Fresh clone answers 500 until `data/` exists
- **Symptom**: `npm run dev` on a new clone fails with "Cannot open database because the directory does not exist".
- **Root cause**: nothing creates the data directory before SQLite opens the file.
- **Affected code**: `initDb()` in `src/lib/db/index.ts`.
- **Suggested fix**: `fs.mkdirSync(path.dirname(DB_PATH), { recursive: true })` before `new Database()`.
