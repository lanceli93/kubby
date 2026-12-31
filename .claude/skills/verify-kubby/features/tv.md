# TV

## Sub-features
Shelf, show page with seasons, episode player with next and previous, watched state, Next Up.

## How to get to it (user POV)
`/tv` → box → show → Episodes. In the player `N` and `P` change the episode.

## Driving it with verify.mjs
`tv`. Episode 1 is an mp4 and episode 2 an mkv, so `N` also changes the way of playing.

## Gotchas
- Known bug: titles from NFO files are ignored, and a second scan wipes what TMDB gave.
