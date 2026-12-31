# Photos

## Sub-features
Timeline by month, viewer, videos between the photos, albums.

## How to get to it (user POV)
`/photos`, click a tile; arrow keys go on.

## Driving it with verify.mjs
`photos`. Tiles have `data-id`, the viewer is a dialog named after the file. The videos: mp4 as it is, mov repacked, MPEG-4 converted, HEVC.

## Gotchas
- A failed video shows a dark frame and no error. Only the painted picture tells.
- Videos here use `/stream/decide` and HLS, not the player of the films: test both after a change to `lib/transcode`.
- Known bug: HEVC stays black in a browser without HEVC, like Playwright's Chromium.
