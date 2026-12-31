---
name: kubby
description: >
  Kubby project reference: architecture, conventions, and release workflow
  for this repo. Use this WHENEVER working on the
  Kubby codebase — implementing a feature, fixing a bug, understanding project
  structure, touching the DB schema, or packaging/releasing — even if the request
  doesn't name "Kubby". Read it before planning any non-trivial change.
user_invocable: true
---

# Kubby Project Reference

> **Two interfaces.** The film side and all neutral pages (search, preferences, admin,
> metadata) use the liquid glass UI in `src/liquid/`; Photos, Music and TV keep the
> classic one. Read `references/liquid-ui.md` before any UI work.

Self-hosted media server built with Next.js. Dark cinema theme (shared across all
domains). Multi-domain: **🎬 Cinema** (Jellyfin-compatible movie libraries — NFO +
folder structure, TMDB scraping, playback of nearly any format, styled subtitles, multi-dimension ratings, 今晚看什么
draw-a-hand recommendations),
**📺 TV** (series/anime libraries — three-tier shows→seasons→episodes, SxxExx +
`Season NN`/`Specials` folder parsing, TMDB `/tv` scrape, per-episode progress + Next
Up, shared player), **📷 Photos** (photo + video timeline library — EXIF,
virtual-scroll grid, lightbox, inline video playback), and **🎵 Music**
(album/artist/song library — `music-metadata` tag scan, embedded/folder cover art,
HTTP-Range audio streaming with ffmpeg→mp3 fallback, an always-mounted global player).

## Domain separation

Each media domain owns independent tables / scanner branch / API routes / homepage,
but shares infra: library management, image serving, the playback pipeline
(`lib/playback`, `lib/player`), auth, and i18n. Two domain switchers
exist, both gated on the same library-presence hooks (`useHasPhotoLibrary()` /
`useHasMusicLibrary()` / `useHasTvLibrary()`) and both ordered Cinema → TV → Photos →
Music: (1) a dropdown on the Kubby brand in `AppHeader`, and (2) the **left drawer's
top "MEDIA" group** (`NavSidebar`), which lists the domains as `DomainCard`s (fanned
preview art from `/api/domains/preview`) with the active one highlighted + checked
(`useCurrentDomain()`); both switch via the spatial `startDomainTransition` — this is the always-available
switcher, present even on the detail/library/search pages where the header collapses
the brand dropdown into back-nav. The drawer group replaced the old cinema-only
`Home` item + the redundant single-entry Media group. `DomainCookieSync` persists the last domain
(`cinema`/`tv`/`photos`/`music`) in a `kubby-domain` cookie so the root can jump to the
right homepage; it self-heals a stale `tv`/`photos`/`music` cookie when no library of
that type exists (the Edge proxy redirect can't query the DB). **When adding a domain,
follow this separation — do not fork the movie code path.** TV was the fourth domain
built this way: it mirrors the movie skeleton (tables/API/user-data) but keeps its own
isolated cast tables (`tv_people`, never cinema `people`) and reuses the video player
via a `basePath` option on `usePlaybackSession`/`useProgressSave` (`/api/tv/episodes/{id}`
vs `/api/movies/{id}`) rather than forking it. Unlike photos/music, **TV keeps
scraper/NFO** (`<tvshow>`/`<episodedetails>` + TMDB `/tv`).

**Cross-domain operations are a cardinal sin.** All domains share one
`media_libraries` table (by `type`) + the `["libraries"]` cache, so it's easy to
read/show/delete another domain's data by accident. Rules: allowlist the current
domain (`type === "movie"`, never a `!== "photo"` blocklist that rots when a domain
is added); count per-domain tables (movies/photo_items/music_tracks/tv_episodes); and gate every
destructive/global side-effect on the library's own `type` server-side, cleaning up
that domain's `metadata/…/{libraryId}/` artifacts on delete. Full detail +
the three real bugs this came from: `references/feature-patterns.md` → Cross-domain
safety.

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Framework | Next.js 16 (App Router) + TypeScript |
| UI | shadcn/ui + Tailwind CSS v4 |
| Database | SQLite (better-sqlite3, WAL) + Drizzle ORM |
| Auth | NextAuth.js v5 (Credentials + JWT) |
| Data fetching | TanStack React Query |
| i18n | next-intl (cookie-driven, en/zh) |
| Video | FFmpeg as a pipe into Media Source Extensions; HLS sessions for iPhone/iPad and photos |
| 3D/360° | Three.js (dynamic import, code-split ~500KB chunk) |
| Launcher | Go (getlantern/systray) for macOS/Windows desktop packaging |

## Core Architecture Invariants

These hold across the whole codebase — know them before changing anything.

- **DB lazy init**: `src/lib/db/index.ts` uses `Proxy` to defer connection until
  first access (avoids SQLite lock during Next.js multi-worker build).
- **globalThis singleton**: `src/lib/transcode/transcode-manager.ts` survives
  Next.js dev hot reload (version key in the global).
- **Playback**: the browser chooses how to play (`src/lib/player/choose.ts`): the file, a
  pipe with the picture copied, or a converted one (`src/lib/playback/pipe.ts`). Read
  `references/architecture.md` → Video Playback before touching any of it.
- **Media files** are sent with `serveFile()` (`src/lib/serve-file.ts`), nothing else.
- **Centralized paths**: `src/lib/paths.ts` manages all data/config/metadata paths
  via `KUBBY_DATA_DIR` env. Never hardcode paths.
- **Auth split**: `auth.config.ts` (lightweight, Edge-compatible, no DB) + `auth.ts`
  (full, with DB). Middleware imports the lightweight one.
- **API authorization is per-handler**: the Edge proxy only checks *login* (and
  `/api/users`, `/api/setup`, `/api/filesystem` are public prefixes). Every route calls
  `requireUser()` or `requireAdmin()` from `src/lib/auth-guard.ts` (DB-backed — the JWT's
  `isAdmin` is frozen at sign-in). Shared/global mutations are admin-only; personal data
  (ratings, favorites, bookmarks, progress, own prefs) is per-user. UI hides admin
  controls via `useIsAdmin()` — cosmetic only. See `references/architecture.md` →
  Authentication.
- **Data directory resolution** (launcher): `KUBBY_DATA_DIR` env > `config.json`
  `dataDir` > OS default. Windows installer provides a custom page; upgrade
  preserves the previous choice via registry.

## Critical Pitfalls (these break production if missed)

> **Schema changes require TWO updates.** Adding a column to
> `src/lib/db/schema.ts` is NOT enough — you MUST also add a matching
> `ALTER TABLE ... ADD` statement to the `pending` migration array in
> `src/lib/db/index.ts`. That array runs on every startup with try/catch (skips if
> the column exists). Without it, existing databases crash with `no such column`.
> `npx drizzle-kit push` only works for local dev; production/packaged builds rely
> solely on the migration array.

> **NEVER use `gh release create`.** CI auto-creates a draft release with built
> assets when a `v*` tag is pushed. `gh release create` makes a **duplicate**
> release. Always `gh release edit` + `gh api PATCH` the CI-created draft. See
> `references/release-workflow.md`.

> **Publishing needs `make_latest=true`.** A bare `-F draft=false` PATCH publishes
> but leaves the OLD version marked "Latest" — the repo homepage keeps showing the
> previous release, so the new one is invisible. Always add `-F make_latest=true`.
> See `references/release-workflow.md` step 6.

> **Tag push builds ALL platforms.** To test a single platform, use
> `gh workflow run release.yml --field platform=win-x64` (or
> `darwin-arm64`). Only push a `v*` tag for a full release. **macOS Intel
> (`darwin-x64`) is no longer built or shipped (dropped after v0.8.0)** — CI builds
> only darwin-arm64 + win-x64; don't add an Intel row to release notes.

## Common Commands

```bash
npm run dev                    # Dev server at localhost:3000 (bare `next dev`, no port flag)
npm run build                  # Production build (standalone)
npx drizzle-kit push           # Push schema changes to DB (local dev only)
npx tsc --noEmit               # Type check without emitting
npm run lint -- --quiet        # Errors only; GitHub runs types, lint and build on every push (.github/workflows/check.yml)
npm run verify -- --build      # Drive the built app in a browser: every domain, playback, access (skill verify-kubby)
npx tsx scripts/package.ts     # Package for current platform
```

**Stale CSS after `git stash` / branch switch while `next dev` runs**: Turbopack's
persistent dev cache (`.next/dev`) can keep serving the reverted `globals.css` even
after the file is restored AND after a server restart (symptom: new classes exist in
the source but not in the served `[root-of-the-server]…css`). Fix: stop the server,
delete `.next/dev`, restart. Avoid stashing while the dev server is up.

**Testing a change in an isolated git worktree** (so it doesn't disturb the main
dev server / uncommitted WIP). Three gotchas, all learned the hard way:
- **`.env.local` is gitignored** → `git worktree add` does NOT carry it over, so
  NextAuth throws a `Configuration` error (`/api/auth/error`). Copy it in:
  `cp <main>/.env.local <worktree>/.env.local`.
- **A junctioned `node_modules` breaks Turbopack** ("Symlink node_modules is
  invalid, it points out of the filesystem root"). Either run a real `npm install`
  in the worktree, or junction `node_modules` from the main repo AND run dev with
  the **webpack** engine: `node node_modules/next/dist/bin/next dev --webpack`.
- **Point the worktree at the real library** with `KUBBY_DATA_DIR=<main>/data`
  (otherwise it uses the empty `<worktree>/data`), and give it a **different port**
  (`PORT=3001`) so it coexists with the main `:3000` server.

## Versioning

Version priority: `KUBBY_VERSION` env (CI from git tag) > `package.json` `"version"`.
`scripts/package.ts` `syncVersionToAllFiles()` auto-syncs the version to all platform
files at build time (NSIS installer, Windows exe winres, macOS Info.plist) — no
manual edits. Release flow: push `v0.x.y` tag → CI extracts version → passes as
`KUBBY_VERSION` → all platform files updated. Local builds fall back to
`package.json`. Full release checklist in `references/release-workflow.md`.

## Doc Maintenance (per project CLAUDE.md)

- After a big feature: update **this skill** (`SKILL.md`, `references/architecture.md`,
  `references/feature-patterns.md`) — the skill is the reference kept current, NOT
  `docs/architecture-v0.x-mvp.md` (no longer maintained). Verify against the actual
  shipped code, and grep for stale counts/claims (e.g. "N tables", "N namespaces")
  before committing.
- Remove completed items from `docs/feature-request.md`. There is **no completed-
  features log** any more — git commits + this skill are the record
  (`docs/archive/feature-completed.md` is the frozen historical log; don't append).
- Git commit with a short message after many code changes, and call out that you
  committed / updated docs.

## Reference Files — read on demand

| File | When to read |
|------|-------------|
| `references/architecture.md` | Project structure, DB schema (34 tables), API endpoints, scanner (movie + tv + photo + music branches), playback internals (video HLS + audio direct/transcode, play counting), theme, i18n, data dirs, mobile responsive. Read when implementing features or fixing bugs that touch these. |
| `references/feature-patterns.md` | How a specific feature is built — 360° player, player controls, navigation, domain switcher, photos timeline/albums/lightbox, music library + global player, 今晚看什么 recommendations (engine + swappable 3D scenes), tier rarity card FX, GlassToast, metadata browser/editor, people body metadata, dimension management, UI design system. Read the one section matching your task. |
| `references/liquid-ui.md` | The film-side interface: UI switch, WebGL stage vs CSS glass, folder map, pitfalls, what was retired. Read before any UI work outside Photos/Music/TV. |
| `references/release-workflow.md` | Packaging, testing builds, creating and publishing releases. |
| `references/readme-media-capture.md` | (Re)generating README screenshots + animated demos: ffmpeg ddagrab recording, mp4→animated-WebP, chrome-devtools MCP screenshots, seeding demo data (ratings/bookmarks/gallery) via API, prod-build-on-8665 setup. Read when updating `docs/screenshots/`. |
| `docs/architecture-v0.x-mvp.md` | Historical architecture snapshot — **no longer maintained**; keep this skill current instead. Read only for background on how earlier versions were structured. |
