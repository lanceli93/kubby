# Music

## Sub-features
Home, albums, artists, songs, a player that stays while pages change.

## How to get to it (user POV)
`/music` → album → Play All.

## Driving it with verify.mjs
`music`. The sound element is not in the page; `window.__playing` holds everything that was started.

## Gotchas
- A changed button is no proof of sound: the clock of the element has to run.
