---
name: verify-kubby
description: Proves in a real browser that Kubby works - films, TV, photos, music, playback, access rights, separation of the domains. Use after any change to the app, before a merge, to reproduce a bug, or when asked to "verify", "smoke test" or "check for regressions".
---

# Verify Kubby

Starts this checkout's production build on its own port with an empty data directory and small
media it makes itself, signs in through the login page, and uses the app the way a person does.
It never touches `data/` or a running dev server. Nothing is downloaded.

```bash
npm run verify -- --build        # build, then everything (about 1 minute after the build)
npm run verify -- player tv      # some features, on the build that is there
npm run verify -- --keep cinema  # leave it running to look around; stop with --down
npm run verify -- --help
```

Needs `ffmpeg` with libx264 and libx265, and once `npx playwright install chromium`.

**When:** on your own machine before a merge into main; GitHub runs it before every release
(`.github/workflows/verify.yml`), not on every push.

## Doctor

`npm run verify -- --doctor` says why a checkout cannot be driven: no build, a build older than
the source, no ffmpeg, a port somebody else has. It also runs before every run.

## Reading the result

| Line | Meaning |
|---|---|
| `pass` | done as a person would, and the result was there |
| `FAIL` | broken; a picture of that moment is in `.verify/out/FAILED-*.jpg` |
| `known` | a bug listed in `docs/bugs.md`, with exactly the error it is known for |
| `fixed?` | a known bug that passes now: take away its mark and its entry in `docs/bugs.md` |

Exit code 0: nothing new is broken. 1: a check failed. 2: the app could not be driven, which is
**not** a pass. `.verify/out/report.json` has the same for scripts, `.verify/server.log` the server's side.

## What counts as proof

- **Look at the result the person wants, not at the absence of errors.** A black video in the photo
  viewer throws nothing. `plays()` wants a clock that runs, a picture that is not black, and a
  picture that changes.
- **Go the way a person goes.** Opening `/movies/{id}/play` directly gives Back nowhere to go.
  The API may prepare and confirm, it does not replace the click under test.
- **Look at what is stored**, not only at what is shown: reload, or ask the server.
- **A call that answers 200 may still have failed.** Scans report errors inside the stream: use `me.scan(id)`, which wants the scan to go through.
- **A check that was never red proves nothing.** Break the code on purpose, see it fail for that
  reason, restore the code. Do this for every new check.
- **Never weaken a check to make it green.** A real bug goes into `docs/bugs.md` and gets
  `{ bug, error }` as the third entry of its check.
- The one who wrote a change should not be the only one to verify it: for a large one, give
  a fresh agent the diff and this skill.

## Adding a check

`features/README.md` says what is covered and what is not. Checks are `[name, run, known?]` in
`scripts/checks/`; `run` gets `{ me, viewer, browser, film, show, episodes, libraries }`. Use
`me.until()` and `me.plays()`, never a fixed sleep; find things by role and label. New media goes into
`scripts/fixtures.mjs` (raise `VERSION`). Changed what a feature does? Change its file here in the same commit.

## Cleanup

A run stops the server it started. `.verify/` (gitignored, about 150 MB) keeps the media and the
evidence until the next run.
