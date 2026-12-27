# Liquid glass UI (cinema domain + neutral pages)

Since the 2026-12 redesign the film side runs a new interface. **Photos, Music and TV
still run the classic one.** Decisions and user taste: `docs/liquid-ui-plan.md`.

## Which UI is on
`html[data-ui="liquid" | "classic"]`, decided by path only: `/photos`, `/music`, `/tv`
→ classic, everything else → liquid. Set by an inline script before first paint
(`src/liquid/shell/ui-mode.ts`), kept in sync by `shell/liquid-root.tsx`.
- New styles must be scoped to `html[data-ui="liquid"]` or use the `liquid:` Tailwind
  variant. Shared components (`components/ui/*`, `StarRatingDialog`, `FrameScrubber`,
  `PersonCard`, player) carry both looks — check a `/tv` page after touching them.
- Write only unprefixed `backdrop-filter`: Lightning CSS merges a hand-written
  `-webkit-` pair into the prefixed one, which Chrome ignores.

## Two renderers, one glass
| | Where | Docs |
|---|---|---|
| **Stage** (one persistent WebGL2 canvas) | `/`, `/movies`, `/movies/[id]`, `/people/[id]` | `src/liquid/stage/README.md` |
| **CSS glass** (`<Glass>`, `GlassButton`, `GlassSegmented`, `GlassPopover`, `LiquidPage`) | everything else, dialogs, menus | `src/liquid/README.md` |

Controls floating over the canvas use `layer="stage"`: they register in
`glass-registry.ts` and the canvas draws their body while `html[data-stage="on"]`.
Read the two READMEs before touching either; they hold the API, tokens and rules.

## Map of `src/liquid/`
| Folder | What |
|---|---|
| `stage/` | engine, shaders, poster/still LRU, slab physics, bookmark timeline, idle spotlight |
| `wall/` | `<LiquidWall>` for `/` and `/movies` (films, people, favourites, continue watching), URL query, filter/sort panels, `dom-wall.tsx` fallback without WebGL2 |
| `scene/` | layout shared by film and person pages (title glow, facts, strips) |
| `detail/` | film page: bookmark tube, lens, tabs, dossier, play cluster |
| `person/` | person page, gallery manager |
| `book/` | photo book (three.js, dynamic import, walnut desk) |
| `meta/` | metadata editors, browser, rating pad, frame grab |
| `settings/`, `shell/` | settings rows, auth panel / header, menu, phone tabs, `LiquidPage` |

## Behaviour worth knowing
- Opening a poster starts the card in the same frame as `router.push`; the page's text
  fades in on `sceneReady`. Going back starts on `popstate`. Pages on the stage must be
  transparent and call `useStageScene`, or the stage shuts down after 1.4 s.
- All frame requests go through the engine's guarded `schedule()`. A second rAF inside
  a frame doubles every frame and freezes the tab (happened once).
- Leaving stage routes frees GPU memory after 1.5 s; the first scene declared after a
  restart must count as an entrance, not an update (black page bug).
- Rating tiers: `stage/tiers.ts` (`TIER_LOOKS`). Title light moves left → right only.
- Idle spotlight: 6 s idle, 8 s per film; `?spot=2000` shortens it in dev,
  `?stage=off` forces the DOM wall, `window.__stage` is the engine (dev only).
- `/api/movies?deep=1` makes `search` cover original title and credited people;
  `/api/search` does so for films always.
- Saving rating dimensions recomputes every personal rating from the stored per-dimension
  scores (old behaviour, surprising in test data).

## Retired
Home hero mosaic for films/people, Cover Flow for films, genre rows, favourites browser,
film-side tilt cards. `hero-mosaic.tsx`, `poster-wall.tsx`, `ambient-field.tsx`,
`tilt-card.tsx`, `tier-fx.*` stay because TV / Music (and the DOM fallback) use them.
`/api/movies/hero-wall`, `/api/people/hero-wall` and their config columns have no caller
now; kept until the user decides whether the mosaic returns as a screensaver.

## Testing
`node data/liquid-test/tools/shoot.js` (headless Chrome, real GPU, many can run at once),
`perf.js` (frame times on a production build), `stage-paths.js` (leave/return paths).
Data: `data/liquid-test` (gitignored), start with `KUBBY_DATA_DIR` pointing there.
