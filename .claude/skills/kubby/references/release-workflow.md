# Kubby Release Workflow

Step-by-step process for packaging, testing, and publishing a new Kubby release.

## CI Workflows

| Workflow | File | Trigger | Output |
|----------|------|---------|--------|
| Release | `.github/workflows/release.yml` | `v*` tag push or `workflow_dispatch` | macOS DMG (Apple Silicon arm64 only — Intel x64 dropped after v0.8.0) + Windows exe → GitHub Release (draft) |
| Docker | `.github/workflows/docker.yml` | `v*` tag push or `workflow_dispatch` | `ghcr.io/lanceli93/kubby:{version}` (amd64) |
| Verify | `.github/workflows/verify.yml` | called by both above; by hand from the Actions page | `npm run verify` in a browser, about 5 minutes; pictures and report as artifact `verify` |
| Check | `.github/workflows/check.yml` | every push | types, lint, build |

**Verify gates both releases**: if a check fails, no installer, no draft release and no Docker image
is made. `release.yml` skips it only when run by hand for a single platform. When it fails on a tag,
fix it on main, then delete the tag (`git push origin :v{x.y.z}`) and set it again. The two workflows
verify on their own: look at both, one may have gone through.
Step 1 below runs it before there is a tag, so that is where a failure should show up.

## Release Steps

### 1. Test packaging on all platforms

Without `gh`: push a branch `tmp/package` whose `release.yml` has `branches: ["tmp/package"]` under `push`, read the
result from the public API, delete the branch afterwards. Nothing is published, that needs a tag.

```bash
gh workflow run release.yml --field platform=all
```

Wait for both jobs to pass (darwin-arm64, win-x64). Monitor:

```bash
gh run list --workflow=release.yml --limit 1
gh run watch <run-id> --exit-status
```

If a build fails, check logs with `gh run view <run-id> --log-failed`, fix the issue, push, and re-trigger. A failed Verify names the check in the annotations of the run.

### 2. User testing

Ask the user to download artifacts from the Actions run page and test:

```bash
# Show artifact sizes
gh api repos/lanceli93/kubby/actions/runs/<run-id>/artifacts \
  --jq '.artifacts[] | "\(.name): \(.size_in_bytes / 1024 / 1024 | floor)MB"'
```

The artifacts URL: `https://github.com/lanceli93/kubby/actions/runs/<run-id>`

Wait for user confirmation before proceeding.

### 3. Tag and push

```bash
git tag -a v{x.y.z} -m "v{x.y.z}"
git push origin v{x.y.z}
```

This automatically triggers both `release.yml` (builds all platforms + creates draft release) and `docker.yml` (builds + pushes Docker image).

### 4. Wait for builds

```bash
# Release workflow
gh run list --workflow=release.yml --limit 1
gh run watch <run-id> --exit-status

# Docker workflow
gh run list --workflow=docker.yml --limit 1
gh run watch <run-id> --exit-status
```

### 5. Write release notes

**Before the tag**: write `docs/releases/v{x.y.z}.md` (first line `# v{x.y.z} — Title`, then the notes as below).
`release.yml` puts it into the draft, so nothing has to be edited on GitHub and the draft only needs "Publish".
Without that file the draft gets GitHub's own list of commits and is edited as follows.

> **IMPORTANT**: Do NOT use `gh release create` — CI already created a draft release with assets in step 3-4. Using `gh release create` will create a **second** release for the same tag (one with assets, one with notes). Instead, always **edit** the existing draft.

Get commits since last release:

```bash
gh release list --limit 1                    # Find previous tag
git log v{prev}..v{new} --oneline            # List changes
```

Update the draft with meaningful content:

```bash
gh release edit v{x.y.z} --notes "$(cat <<'EOF'
## What's New

### Feature Name
Description of the feature.

## Bug Fixes

- Fixed specific bug description

## Downloads

| Platform | File |
|----------|------|
| macOS (Apple Silicon) | `Kubby-arm64.dmg` |
| Windows | `KubbySetup.exe` |
| Docker | `ghcr.io/lanceli93/kubby:{x.y.z}` |

**Full Changelog**: https://github.com/lanceli93/kubby/compare/v{prev}...v{x.y.z}
EOF
)"
```

### 5b. Upload the demo asset pack (only if `demo-assets/` changed)

> **Easy to forget, breaks Demo Mode for packaged users if missed.** `DEMO_ASSETS_URL`
> (`src/lib/demo/fetch-assets.ts`) is pinned to ONE release tag's `demo-assets.tar.gz`.
> If this release changed the demo content, that URL must have been bumped to THIS tag
> (a code change in the release), AND the rebuilt tarball must be uploaded to this
> release — otherwise the download 404s. If the demo content did **not** change, skip
> this step (the old release's asset keeps resolving).

```bash
npx tsx scripts/build-demo-assets.ts          # rebuild demo-assets/ + demo-assets.tar.gz (dev box only)
gh release upload v{x.y.z} demo-assets.tar.gz --clobber
```

The tarball is ~75 MB; the upload can take several minutes on a slow uplink. Confirm it
landed alongside the platform installers:

```bash
gh api repos/lanceli93/kubby/releases/<RELEASE_ID> --jq '[.assets[].name]'
# expect: demo-assets.tar.gz + the 2 platform files (arm64 DMG + Windows exe)
```

### 6. Publish

Edit the draft to add title, notes, and publish in one step:

```bash
gh api -X PATCH repos/lanceli93/kubby/releases/<RELEASE_ID> \
  -f name="v{x.y.z} — Title" \
  -F draft=false \
  -F make_latest=true \
  -f body="$(cat <<'EOF'
## What's New
...release notes...
EOF
)"
```

To find the draft release ID:

```bash
gh api repos/lanceli93/kubby/releases --jq '.[] | select(.tag_name=="v{x.y.z}" and .draft) | .id'
```

> **Pitfall: publishing via raw PATCH does NOT mark the release "Latest".** `gh release create` defaults `make_latest=true` automatically, but a bare `-F draft=false` PATCH (no `make_latest` field) leaves GitHub's "Latest" flag on whatever the previous newest release was — the new version publishes successfully but stays invisible on the repo homepage. Always include `-F make_latest=true` explicitly in the PATCH call. If this was missed, fix after the fact with:
> ```bash
> gh api -X PATCH repos/lanceli93/kubby/releases/<RELEASE_ID> -f make_latest=true
> ```
> Verify with `gh release list --limit 3` (should show `Latest` next to the new tag) or `gh api repos/lanceli93/kubby/releases/latest --jq .tag_name`.

### 7. Verify Docker image

```bash
gh run list --workflow=docker.yml --limit 1
# Confirm the run triggered by the tag completed successfully
```

The Docker image is tagged as both `{version}` and `latest` on tag pushes.

## Platform Configs

| Platform | Build runner | Artifact | Notes |
|----------|-------------|----------|-------|
| darwin-arm64 | macos-latest | Kubby-arm64.dmg | Apple Silicon |
| win-x64 | windows-latest | KubbySetup.exe | NSIS installer, needs `choco install nsis` |

## Package Contents (~80-110 MB per platform)

```
kubby(.exe)          # Go launcher (~9MB)
node/                # Node.js 25 runtime
bin/
  ffprobe(.exe)      # Video probe
  ffmpeg(.exe)       # HLS transcoding
server/              # Next.js standalone
  server.js
  node_modules/      # Minimal deps (better-sqlite3, sharp)
  .next/
  public/
```

## Troubleshooting

- **npm ci fails with lockfile mismatch**: CI Node.js version must match local (currently Node 25). Update `node-version` in `release.yml`.
- **Windows: KubbySetup.exe not generated**: `makensis` not found. CI uses `choco install nsis`. Locally: `brew install nsis` (macOS) or `choco install nsis` (Windows).
- **Native module crash on target platform**: Both `server/node_modules/better-sqlite3/` AND `server/.next/node_modules/better-sqlite3-*/` must have the correct platform binary. The package script handles this via `swapNativeModules()`.
- **Every route 500s on user machines with `Cannot find module 'better-sqlite3-<hash>'`**: Turbopack emits `serverExternalPackages` (better-sqlite3, sharp) as `.next/node_modules/<pkg>-<hash>` **symlinks** pointing at the build host's `node_modules` (outside the bundle). Two things bake an absolute build-machine path (e.g. `/Users/runner/work/kubby/...`) into the shipped bundle: (1) copying those links verbatim from standalone, and (2) `fs.cpSync`'s default `verbatimSymlinks:false`, which re-absolutizes relative links on *every* copy — including the DMG-staging copy. Fix (in `package.ts`): `fixStandaloneSymlinks()` repoints each link to the in-bundle relative target `../../node_modules/<pkg>`, and `copyDirRecursive()` passes `verbatimSymlinks:true` so those relative targets survive both the assemble copy and the DMG-staging copy. **Invariant:** no symlink inside the shipped `.app` may resolve to an absolute `/Users/...` path — verify with `find Kubby.app -type l` + `readlink`.
- **Unsigned `.app` won't open on macOS**: the app is only ad-hoc signed (no Developer ID / notarization), so on Sequoia+ users get "damaged / can't be opened" with no bypass button. The reliable fix is `xattr -dr com.apple.quarantine /Applications/Kubby.app` (documented in both READMEs). "Right-click → Open" is dead for un-notarized apps on current macOS.
