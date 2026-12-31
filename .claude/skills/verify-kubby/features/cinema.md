# Cinema

## Sub-features
Shelf of libraries, wall of posters, film page, favourites, search over films and people.

## How to get to it (user POV)
`/movies`: a box opens the wall, a poster opens the film. The heart is on the film page, search in the top bar.

## Driving it with verify.mjs
`cinema`. The wall is WebGL; over every poster lies a link `a[data-wall-index]` with the title as its label. Click at its place with the mouse.

## Gotchas
- `/movies` shows boxes, `/movies?libraryId=all` the films.
- Without a graphics card the wall takes up to 45 s. `VERIFY_GPU=1` uses the card.
