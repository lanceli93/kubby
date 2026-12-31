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


## Episodes of a known show get no titles or texts from TMDB when they are new to Kubby
- **Symptom**: a new episode or season of a show scanned earlier stays "Episode N". The same after renaming or moving the show's folder, after a scan while its disk was not mounted, and when TMDB failed for a season in the first scan.
- **Root cause**: TMDB is asked only while `tvshow.nfo` does not exist; a show in another folder is a new show, but brings its NFO along.
- **Affected code**: the condition before `scrapeTvShow()` in `src/lib/scanner/tv-scanner.ts`.
- **Suggested fix**: ask for a season when one of its episodes on disk has nothing stored. Until then: delete the show's `tvshow.nfo` while TMDB can be reached, and scan again.

## Correcting a wrong TMDB match leaves the wrong show's episode texts
- **Symptom**: after replacing a wrong `tvshow.nfo` by the right one and scanning, the show is right, its seasons and episodes keep the texts of the other show.
- **Root cause**: stored texts are kept when nothing newer is known; nobody notices that the show became another one.
- **Affected code**: `episodeData` and `seasonData` in `src/lib/scanner/tv-scanner.ts`.
- **Suggested fix**: when the TMDB id of the NFO differs from the stored one, do not take over stored texts, and ask TMDB for the seasons.

## Film and show titles made of digits lose characters
- **Symptom**: `<title>007</title>` in an NFO becomes "7", "1.10" becomes "1.1". Seen with episodes, fixed there; films and shows still use the same parser settings.
- **Root cause**: `XMLParser` turns text into numbers unless `parseTagValue` is false.
- **Affected code**: `parseNfo()` and `parseTvShowNfo()` in `src/lib/scanner/nfo-parser.ts`.
- **Suggested fix**: `parseTagValue: false` there too, then look at every field that is compared with a number.

## Closing the tab loses the position
- **Symptom**: closing or reloading the player's tab forgets up to 10 seconds of watching; right after a jump the new place is lost altogether.
- **Root cause**: the position is saved every 10 seconds and by the Back button, not when the page goes away.
- **Affected code**: `src/hooks/use-progress-save.ts`.
- **Suggested fix**: save on `pagehide` with `fetch(…, { keepalive: true })`.
