# Liquid glass UI (all domains)

Since 2026-12 every page runs it. Decisions and user taste: `docs/liquid-ui-plan.md`
(films), `docs/liquid-ui-domains-plan.md` (TV, music, photos).

## Which UI is on
`html[data-ui="liquid" | "classic"]`, decided by path only. `CLASSIC_AREAS` is empty now, so
it is always liquid; the switch stays until the old components are deleted. Set by an inline script before first paint
(`src/liquid/shell/ui-mode.ts`), kept in sync by `shell/liquid-root.tsx`.
- New styles must be scoped to `html[data-ui="liquid"]` or use the `liquid:` Tailwind
  variant. Shared components (`components/ui/*`, `StarRatingDialog`, `FrameScrubber`,
  `PersonCard`, player) still carry both looks.
- Write only unprefixed `backdrop-filter`: Lightning CSS merges a hand-written
  `-webkit-` pair into the prefixed one, which Chrome ignores.

## Two renderers, one glass
| | Where | Docs |
|---|---|---|
| **Stage** (one persistent WebGL2 canvas) | walls, detail and person pages of films, TV and music (`/music`, albums, artists); not photos | `src/liquid/stage/README.md` |
| **CSS glass** (`<Glass>`, `GlassButton`, `GlassSegmented`, `GlassPopover`, `LiquidPage`) | everything else, dialogs, menus | `src/liquid/README.md` |

Controls floating over the canvas use `layer="stage"`: they register in
`glass-registry.ts` and the canvas draws their body while `html[data-stage="on"]`.
Read the two READMEs before touching either; they hold the API, tokens and rules.

## Map of `src/liquid/`
| Folder | What |
|---|---|
| `stage/` | engine, shaders, poster/still LRU, slab physics, bookmark timeline |
| `wall/` | `<LiquidWall>` for `/` and `/movies` (films, people, favourites, continue watching), URL query, filter/sort panels, `dom-wall.tsx` fallback without WebGL2 |
| `scene/` | layout shared by film and person pages (title glow, facts, strips) |
| `detail/` | film page: first screen with a dock (play, bookmark tube, jump words), lens, sections below (`section.tsx`) |
| `person/` | person page, gallery manager |
| `book/` | photo book (three.js, dynamic import, walnut desk) |
| `player/` | which player films open in: picker, preference, launch notices |
| `domains.ts` | what differs per domain (routes, API, query keys, tabs) for wall and pages |
| `show/` | TV show page |
| `photos/` | timeline, albums, viewer (DOM only, no stage) |
| `music/` | album, artist, songs list; `player/` = pill + full view of the global player |
| `meta/` | metadata editors, browser, rating pad, frame grab |
| `settings/`, `shell/` | settings rows, auth panel / header, menu, phone tabs, `LiquidPage` |

## Behaviour worth knowing
- Opening a poster starts the card in the same frame as `router.push`; the page's text
  fades in on `sceneReady`. Going back starts on `popstate`. Pages on the stage must be
  transparent and call `useStageScene`, or the stage shuts down after 1.4 s.
- Film page scrolls (`SceneFrame scroll`): one clean first screen, then bookmarks, cast,
  related, dossier as wrapping rows (`Strip` with `grid`). The wheel is eased on the main
  thread (`scene/glide.ts`) because the canvas draws the pictures and the DOM the words;
  native smooth scrolling lets them drift apart. Scroll position comes back on `popstate`
  only. The person page still has tabs and one sideways strip, no page scroll on desktop.
- No bookmarks and no resume point: the tube is not rendered.
- Home with more than one movie library is the **shelf** (`wantsShelf` in `wall/query.ts`:
  no library, search or filter in the URL): one box per library plus "all films"
  (`libraryId=all`, `EVERY`; always read it through `libraryOf()`). Data from
  `GET /api/libraries/shelf` (movie libraries only, newest posters with exactly the same
  paths as `/api/movies`, because tiles and box posters are matched by path). With one library
  the wall opens directly. `libraryId` is not a filter (`filterCount`, `clearFilters` ignore it).
- A box is a `StageItem` with `box`. `stage/box.ts` says where its posters stand (used by the
  shader, the flights and the DOM `Fan`), `shaders/box.ts` draws case, posters and frosted
  front in one quad. Hovering never docks the slab; the tile's `up` spring spreads the posters.
- Flights: `TileField.pourOut` / `gather`, started in `setSource` when `WallSource.scope`
  appears or goes. Tiles start in the slot of the same poster, the rest behind the front one.
  The box is drawn on top with only its front (`shown = 0`) until the posters are back in.
- Opening a box pushes a history entry marked `kubbyShelf`; "back to the shelf" uses
  `history.back()` only then, otherwise it replaces the URL.
- `Renderer.prime()` runs while the shelf is idle, so the first opening does not stall. 2D
  canvases that end up in a texture need `willReadFrequently: true` (GPU readback: 60 ms).
- Library name on a wall = `LibrarySwitch` (popover with covers, searchable from 9 on).
- Panels that can lie over page text (the menu, the player picker) are CSS glass (`layer="dom"`),
  also on stage pages: the canvas is below the DOM, so stage glass blurs the picture but lets
  titles and text show through sharply. `layer="stage"` is only for glass over the canvas itself.
  The phone tabs are stage glass: every page whose DOM text scrolls needs a `mask` that fades it
  out before the bars at both ends (`scene.module.css` `.frame`, `music.module.css` `.songs`).
- Top bar of the wall: `wall/controls.tsx` has width steps in rem (`NARROW`, `COMPACT`, `WORDS`, `ROOMY`),
  measured with the English labels, which are the longest. After adding or renaming a control, check
  every width from 640 to 2560 in both languages: tabs are centered and the tools are not, so they
  overlap instead of wrapping.
- Desktop player (PotPlayer, IINA) is a first-class choice, not a hidden setting: a pill melted
  onto the play drop names the current player and opens `player/player-picker.tsx` (pick = new
  default, "only this time", file or stream). `player/use-player.ts` = state and saving,
  `player/use-launch.tsx` = launching plus notices, `src/lib/external-player.ts` = the launch
  itself; film page, wall menu and search all go through them. `POST /api/movies/[id]/play-external`
  accepts a whitelisted `player` name (never a path), waits for the process to spawn and answers
  `player-missing` / `file-missing`. Without a saved path PotPlayer is found in the usual folders,
  then through its `potplayer://` registry entry. Never start it from a test: intercept the request.
- Walls are posters only. A mix with large stills existed for a day and was dropped at the
  user's request; do not bring it back.
- With few libraries (`shelfPlan` in `wall/layout.ts`: boxes at least 17rem wide in one row) the
  shelf also shows "continue" and "recently added" rows and fills exactly one screen. The plan
  decides counts, sizes and posters per box; `use-wall-data.ts` builds the item list from the same
  plan. Boxes avoid posters that the rows already show (`withoutListed`). A film can be on the
  shelf twice, so the engine remembers the index that was opened (`indexOf`).
- Captions under posters are drawn on the canvas (`StageItem.caption`), like headings. Array
  sizes in `renderer.ts` must cover everything on screen, or tiles stay blank.
- All frame requests go through the engine's guarded `schedule()`. A second rAF inside
  a frame doubles every frame and freezes the tab (happened once).
- Leaving stage routes frees GPU memory after 1.5 s; the first scene declared after a
  restart must count as an entrance, not an update (black page bug).
- Rating tiers: `stage/tiers.ts` (`TIER_LOOKS`). Title light moves left → right only.
- `?stage=off` forces the DOM wall, `window.__stage` is the engine (dev only).
- `/api/movies?deep=1` makes `search` cover original title and credited people;
  `/api/search` does so for films always.
- Saving rating dimensions recomputes every personal rating from the stored per-dimension
  scores (old behaviour, surprising in test data).

## Retired
Home hero mosaic for films/people, Cover Flow for films, genre rows, favourites browser,
film-side tilt cards, the TV hero with its ambient light. `hero-mosaic.tsx`, `poster-wall.tsx`,
`tilt-card.tsx`, `tier-fx.*` stay because TV / Music (and the DOM fallback) use them.
`/api/movies/hero-wall`, `/api/people/hero-wall` and their config columns have no caller
now; kept until the user decides whether the mosaic returns as a screensaver.

## Testing
`node data/liquid-test/tools/shoot.js` (headless Chrome, real GPU, many can run at once),
`perf.js` (frame times on a production build), `stage-paths.js` (leave/return paths).
Data: `data/liquid-test` (gitignored), start with `KUBBY_DATA_DIR` pointing there.
