# Bugs

Bugs found in day-to-day use. Remove an entry once it's fixed; git history is the record.

Each entry: symptom → root cause → affected code → suggested fix.

---

## 1. Bookmark thumbnails, bookmark icons and album covers store absolute paths, so moving the data dir breaks them

- **Found**: 2026-12-15, while moving the data dir from `X:\Kubby` to `D:\GeneralTools\KubbyData` (701 bookmark thumbnails and 14 bookmark icons had to be rewritten in SQL by hand)
- **Symptom**: after the data dir moves (installer data-dir page / `config.json` `dataDir`), every bookmark thumbnail and custom bookmark icon fails to load. `/api/images` returns 403 because the old path is outside the allowed roots. Deleting a bookmark also fails to remove its thumbnail file, silently, so orphaned files pile up.
- **Root cause**: these columns store absolute paths that include the data dir:
  - `movie_bookmarks.thumbnail_path`: `src/app/api/movies/[id]/bookmarks/route.ts` (~L82, L99)
  - `tv_episode_bookmarks.thumbnail_path`: `src/app/api/tv/episodes/[id]/bookmarks/route.ts` (~L81, L97)
  - `bookmark_icons.image_path`: `src/app/api/settings/bookmark-icons/route.ts` (~L91-101)
  - `music_albums.cover_path` (when the cover is extracted to `metadata/music-art`): `src/lib/scanner/music-scanner.ts` (~L184-217)

  `people.photo_path`, by contrast, stores a path relative to the data dir (`metadata/people/...`), resolves it on read with `resolveDataPath()` (`src/lib/paths.ts`), and migration 0027 already converted old absolute values to relative. Bookmarks, icons and album covers never adopted that convention.
- **Suggested fix**:
  1. On write, store the path relative to the data dir (`path.relative(getDataDir(), abs)`).
  2. On read, image serving and delete, resolve it with `resolveDataPath()`.
  3. Add a startup migration to the `pending` array in `db/index.ts`, modelled on 0027: rewrite any absolute value in these four columns that contains `metadata/bookmarks/`, `metadata/bookmark-icons/` or `metadata/music-art/` to a relative path (match both `\` and `/` separators).
  4. Check: change `KUBBY_DATA_DIR` to a copied directory and confirm that bookmark thumbnails, icons and album covers all display.

## 2. A port changed in Settings → Networking never reaches the launcher when a custom data dir is set

- **Found**: 2026-12-15 (noticed while investigating the data-dir move)
- **Symptom**: with a non-default data dir (e.g. `D:\GeneralTools\KubbyData`), the Networking page always shows 8665. After you change the port, it says a restart is required, but the launcher still uses the old port after the restart.
- **Root cause**: `src/app/api/settings/networking/route.ts` (L6-7) reads and writes `path.join(KUBBY_DATA_DIR, "config.json")`. The launcher, however, always reads `config.json` from the fixed directory `%LOCALAPPDATA%\Kubby` (`launcher/config.go` L17-20 / L44-50, `launcher/paths.go`). The two only coincide when the data dir is the default. Otherwise the web side reads and writes an orphan file under the data dir.
- **Suggested fix**: have the launcher pass the config file location to Node explicitly, e.g. a new `KUBBY_CONFIG_PATH` env var set alongside `KUBBY_DATA_DIR` in `launcher/server.go`. The route should prefer that variable and fall back to `KUBBY_DATA_DIR/config.json` for dev/Docker. Keep the existing read-modify-write so other fields such as `dataDir` aren't lost.

## 3. Player page hydration mismatch on iOS (fullscreen button)

- **Found**: 2026-12-16, while testing subtitles under an emulated iPhone UA
- **Symptom**: opening `/movies/[id]/play` (and the TV episode player) on iOS logs "Hydration failed because the server rendered HTML didn't match the client"; React regenerates the whole player tree on the client (Next dev overlay shows "1 Issue").
- **Root cause**: `isIOS` is computed during render from `navigator.userAgent` (`src/app/(main)/movies/[id]/play/page.tsx` ~L163, same pattern on the TV play page). The server render has no `navigator` → `false` → renders the Fullscreen button; the iOS client renders without it.
- **Suggested fix**: compute `isIOS` (and `isMobile`) in a `useEffect`/`useSyncExternalStore` with a server snapshot of `false`, so the first client render matches the server and the button hides after mount.

## 4. Upgrade installer reverts a manually moved data dir to the stale registry value

- **Found**: 2026-12-16, before reinstalling the desktop build after the data dir was moved to `D:\GeneralTools\KubbyData` by editing `config.json`
- **Symptom**: the registry still held `HKLM\Software\WOW6432Node\Kubby\DataDir = X:\Kubby`. The installer's data-dir page defaults to that value, and in silent mode (`/S`) it is used as-is, so an upgrade rewrites `%LOCALAPPDATA%\Kubby\config.json` with `"dataDir": "X:\Kubby"` and Kubby silently opens the old (or a missing) library.
- **Root cause**: `installer/windows/kubby.nsi` `.onInit` (~L73) reads `DataDir` only from the registry, but the launcher's real source of truth is `config.json` `dataDir` (`launcher/config.go`). Nothing syncs the registry when `config.json` changes (manual edit, or any future in-app data-dir move).
- **Suggested fix**: in `.onInit`, read `dataDir` from `%LOCALAPPDATA%\Kubby\config.json` first (same PowerShell `ConvertFrom-Json` trick used for `port` ~L202), fall back to the registry, then `$LOCALAPPDATA\Kubby`. Optionally have the launcher write the registry value when it starts with a `config.json` dataDir that differs.
