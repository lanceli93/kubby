# TV

## Sub-features
Shelf, show page with seasons, episode player with next and previous, watched state, Next Up.

## How to get to it (user POV)
`/tv` → box → show → Episodes. In the player `N` and `P` change the episode.

## Driving it with verify.mjs
`tv`. Episode 1 is an mp4 and episode 2 an mkv, so `N` also changes the way of playing. `fake-tmdb.mjs`, loaded into the server, answers for TMDB; the scraper itself is the real one.

## Gotchas
- Scan twice. TMDB is asked only by the scan that creates `tvshow.nfo`; for months every later scan wiped titles, texts, dates, ratings and season posters.
