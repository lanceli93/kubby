# Player

## Sub-features
Plays a file as it is, repacks it, or converts it; jumps; subtitles; sound tracks; goes on where it stopped.

## How to get to it (user POV)
Film page → Play. `5` jumps to the middle, `C` changes the subtitle, Back leaves.

## Driving it with verify.mjs
`player`. "Film Direct" (mp4), "Film Matroska" (H.264, AC3 5.1 and AAC, SRT) and "Film Convert" (avi) take the three ways.

## Gotchas
- Start from the film's page when Back matters.
- After leaving, no ffmpeg may be left: it would run on for the rest of the film.
- Known bug: closing the tab does not save the position.
