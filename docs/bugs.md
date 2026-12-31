# Bugs

Bugs found in day-to-day use. Remove an entry once it's fixed; git history is the record.

Each entry: symptom → root cause → affected code → suggested fix.

---

## Fresh clone answers 500 until `data/` exists
- **Symptom**: `npm run dev` on a new clone fails with "Cannot open database because the directory does not exist".
- **Root cause**: nothing creates the data directory before SQLite opens the file.
- **Affected code**: `initDb()` in `src/lib/db/index.ts`.
- **Suggested fix**: `fs.mkdirSync(path.dirname(DB_PATH), { recursive: true })` before `new Database()`.


## HEVC videos in the photo library stay black in browsers without HEVC
- **Symptom**: a video shot on an iPhone (HEVC, .mov or .mp4) never starts in the photo viewer when the browser cannot decode HEVC (Firefox on some systems, Chromium without hardware decoding). Films and episodes are fine.
- **Root cause**: `noHevc=1` means both "iOS, wants HLS" and "cannot decode HEVC", and the server answers both with a stream copy, so the browser gets HEVC anyway.
- **Affected code**: `src/app/api/photos/[id]/stream/decide/route.ts`, `needsNoHevc()` in `src/liquid/photos/video.tsx`.
- **Suggested fix**: play photo videos through `src/lib/playback/` like films (the browser says what it decodes), or tell the two cases apart and transcode in the second.
