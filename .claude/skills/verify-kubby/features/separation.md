# Separation of the domains

## Sub-features
Films, TV, photos and music share one table of libraries and must never show, count or delete each other's things.

## How to get to it (user POV)
Every home page and list; Dashboard → Libraries → delete.

## Driving it with verify.mjs
`separation`, the last one because it deletes the photo library. Every list must equal what was put in, not merely contain it.

## Gotchas
- This was broken at least four times. A new list or a new domain belongs in here.
