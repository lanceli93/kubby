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


## A second scan of a TV library wipes the titles, texts, dates and ratings of episodes
- **Symptom**: after another scan every episode is called "Episode N" and has no text, air date or rating. Loses data. Proven on 2026-12-31 by storing them, scanning, and reading them back.
- **Root cause**: only the scan that creates `tvshow.nfo` asks TMDB, so later scans have no `scrapedEp`, and the update writes the fallbacks over what is stored. Episode NFO files, which could give them back, are never read: `parseEpisodeNfo()` has had no caller since the TV domain was added, although the README says they are used.
- **Affected code**: `episodeData` in `src/lib/scanner/tv-scanner.ts`; `parseEpisodeNfo()` in `src/lib/scanner/nfo-parser.ts`.
- **Suggested fix**: for each of the four fields take TMDB, then the episode's NFO, then what is stored, then the fallback.

## Closing the tab loses the position
- **Symptom**: closing or reloading the player's tab forgets up to 10 seconds of watching; right after a jump the new place is lost altogether.
- **Root cause**: the position is saved every 10 seconds and by the Back button, not when the page goes away.
- **Affected code**: `src/hooks/use-progress-save.ts`.
- **Suggested fix**: save on `pagehide` with `fetch(…, { keepalive: true })`.
