[English](README.md) | [中文](README.zh-CN.md)

# Kubby

A self-hosted media server inspired by Jellyfin, reimagined with a modern tech stack. Built with Next.js. Kubby spans four media domains — **movies**, **TV & anime**, **photos**, and **music** — each with its own library, scanner, and browsing experience, all sharing one dark cinema theme.

I've been using Jellyfin since 2022 and check the release notes every week, hoping to see long-requested features finally land. Unfortunately, development moves very slowly — for example, the highly requested lazy loading feature was first proposed in 2020 and still hasn't been implemented. That's understandable given Jellyfin's history: it evolved from Media Browser to Emby to Jellyfin over many years, so every change has ripple effects. So I decided to rebuild a similar local media system from scratch using AI and a modern tech stack — that's how Kubby was born.

The UI was designed with [Kiro](https://kiro.dev) + [Pencil](https://pencil.dev) (vibe design tool). All code was written by [Claude Code](https://claude.ai/claude-code) (with AWS Bedrock API) + Kiro. I didn't write a single line of code. Feature suggestions and discussions are always welcome!

> **Important:** If you share a media library with Jellyfin, enable **Jellyfin Compatibility Mode** when adding the library (available in the setup wizard and library settings). Without it, Kubby will write and modify NFO files in your library folders, which can overwrite Jellyfin's metadata. With compatibility mode on, Kubby treats the library as read-only (no NFO writes) and copies actor photos to its own metadata directory instead of referencing Jellyfin's local paths.

![Kubby home page: a library box opens into a poster wall, a film opens, and back](docs/screenshots/home.webp)

## Basics

- Drop-in compatible with existing Jellyfin and Kodi movie libraries (NFO + folder structure)
- TMDB scraper for automatic metadata, posters, actor photos, and biographies
- In-browser playback with progress tracking and multi-disc support
- Plays MKV, AVI, WMV, FLV, MOV, TS, HEVC, AV1 and HDR files in the browser: as they are where it can, through FFmpeg where it cannot
- Sound tracks, ASS subtitles as they were styled, Blu-ray picture subtitles, pictures over the timeline
- Full mobile support — browse your library and watch videos (including VR 360°) on your phone's browser, with responsive UI, touch-optimized controls, and HEVC hardware decoding on iOS/Android
- English / Chinese interface

## Movies

### Home page

Every library is a box with its newest posters standing in it. Hover and the posters fan out; click and they fly out of the box and lay themselves out as a wall. Go back and they return to the box. What you were watching and what was added last sit right below, so the first screen has everything you usually open Kubby for. The boxes resize to fit: three libraries or thirty, they stay on one page.

The buttons, menus and panels are liquid glass, drawn in WebGL: they bend the posters behind them and melt into each other when they meet. Animations are short and can be interrupted at any point. On a browser without WebGL2 you get a plain poster grid with the same functions.

### Poster wall

Posters only, with title, year and score underneath. Hover one and it lifts into a pane of glass with its details. Films you rated highly get a colored rim and a glowing title, from thin lines for A and B up to flowing gold for SSS. Type to search titles, directors and cast; filter by genre, tag, studio, year and more; switch libraries from the title in the corner. Everything loads as you scroll, there are no pages. Arrow keys, Enter, Esc and right-click all work.

### Film page

The first screen shows the picture, the facts and one bar: play, your bookmarks on the timeline, and the way to everything else. Scroll down for bookmarks, cast, related films and file details.

![Film page](docs/screenshots/film-page.webp)

### External player

For HEVC, DTS, or anything else the browser won't play. The label next to the play button always names the player in use; click it to switch between the built-in player and PotPlayer (Windows) or IINA (macOS), for good or just this once. Opens the local file on the machine Kubby runs on, or a stream elsewhere.

### Photo books

Give an actor a few photos and they become a printed book on a wooden desk, with pages that bend as you turn them.

![Photo book](docs/screenshots/photo-book.webp)

### What to watch tonight

Can't decide? Click the dice and Kubby draws you a hand of five cards: mostly movies, an actor, and sometimes a clip (one of your own video bookmarks, ready to play from the mark). Presets like Hidden gems or Quick watch and your own filters decide what is in the pile. The draw is weighted toward your taste and kept varied, and each card says why it was picked. Lock the cards you like and redraw the rest. There are two themes: a card table and a nebula.

![What to watch tonight](docs/screenshots/tonight.webp)

### Multi-dimension ratings

Define your own rating dimensions for movies (plot, cinematography, soundtrack, ...) and actors (looks, acting skill, ...). Scores average into an overall rating that maps to a tier (SSS/SS/S/A/B/...). You can sort your entire library by any single dimension, so finding "best cinematography" is one click.

### Video bookmarks

Press B during playback for a quick bookmark, or Shift+B to pick an icon, add tags, and write a note. Bookmarks show up on the progress bar and on the film page's timeline. 9 built-in icons, and you can upload your own.

VR and high-bitrate videos can be too heavy for real-time transcoding. Bookmark mode lets you go through any movie frame by frame without playing it: drag the bar and the server extracts a single frame in 1-2 seconds. You can also save a frame straight into an actor's photos.

### 360° VR video

Watch 360° / VR videos in the browser: drag to look around, scroll or pinch to zoom, `R` to reset the view. Bookmarks made in 360° mode also remember the camera angle, so opening one brings back exactly what you were looking at. Works on desktop and mobile.

![360° VR on mobile](docs/screenshots/mobile-vr-360.webp)

### Filmography by age

Actor pages show how old they were in each film, and can sort by it.

## TV & anime

Point Kubby at a folder of TV series or anime and it parses the `Season NN`/`Specials` folders and `SxxExx` filenames into shows → seasons → episodes, scraping `tvshow.nfo`/`episodedetails` and TMDB for posters, episode stills, and cast. Watched state and resume position are kept per episode, and **Next Up** on the TV home page offers the next one across all your shows. The show list can also be browsed as a full-screen Cover Flow wall.

![TV series detail with seasons and episodes](docs/screenshots/tv-detail.webp)

## Photos

A date-sorted library of your photos and videos, built from their EXIF data: a timeline that scrolls smoothly through thousands of items, a lightbox with an info panel and inline video, and albums that never move or duplicate the files.

![Photo timeline (blurred, these are personal photos)](docs/screenshots/photos-timeline.webp)

## Music

Albums, artists and songs from the embedded tags, with cover art from the files or the folder. Collaborations are split so they show up under each artist. The full-screen player has a spinning record, synced lyrics and a spectrum; a compact one stays at the bottom while you browse anything else. Formats the browser can't play are converted on the fly.

![Now Playing](docs/screenshots/music-nowplaying.webp)

Movies, TV, photos and music each have their own home page and share the same account. Switch between them from the menu.

## Quick start (development)

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) — the setup wizard handles admin account creation and media library setup.

## Installation (macOS)

### 1. Download

Download `Kubby.dmg` from the [Releases](https://github.com/lanceli93/kubby/releases) page.

### 2. Install

1. Double-click `Kubby.dmg` to open
2. Drag **Kubby.app** into the **Applications** folder
3. Eject the DMG

### 3. First launch

Kubby isn't signed with an Apple Developer ID, so macOS quarantines it on download. Clear the quarantine flag once, then it opens normally forever:

```bash
xattr -dr com.apple.quarantine /Applications/Kubby.app
```

This is the reliable method on all current macOS versions. After running it, double-click Kubby as usual.

> **Note:** The old "right-click → Open" / "Open Anyway" trick no longer works on recent macOS (Sequoia and later) for apps that aren't notarized — you'll often just see *"Kubby is damaged and can't be opened"* with no bypass button. Use the `xattr` command above instead.

### What happens on launch

- Starts a local server at `http://localhost:8665`
- Opens your browser automatically
- Shows a Kubby icon in the Dock and menu bar (top right)
- Stores data in `~/Library/Application Support/Kubby/`

### Quit

Right-click the Kubby icon in the Dock → **Quit**, or click the tray icon in the menu bar → **Quit**.

### Uninstall

1. Drag Kubby from Applications to Trash
2. (Optional) Delete user data: `rm -rf ~/Library/Application\ Support/Kubby`

### About macOS gatekeeper

| Status | User Experience |
|--------|----------------|
| **Unsigned** (current) | Blocked as "damaged"/"unverified" — clear quarantine once with `xattr -dr com.apple.quarantine /Applications/Kubby.app` |
| **Signed** (Developer ID, $99/year) | "From an identified developer" — user can click Open directly |
| **Signed + Notarized** | No warning at all, same as App Store apps |

## Installation (Windows)

### 1. Download

Download `KubbySetup.exe` from the [Releases](https://github.com/lanceli93/kubby/releases) page.

### 2. Install

1. Double-click `KubbySetup.exe`
2. Follow the installer wizard (choose install location → Install)
3. Check **Launch Kubby** on the finish page

The installer creates Start Menu and Desktop shortcuts.

### 3. First launch

Windows SmartScreen may warn about unsigned apps. Click **More info** → **Run anyway**.

### What happens on launch

- Starts a local server at `http://localhost:8665`
- Opens your browser automatically
- Shows a Kubby icon in the system tray (bottom-right)
- Stores data in `%LOCALAPPDATA%\Kubby\`

### Quit

Right-click the Kubby icon in the system tray → **Quit**. This stops all background processes (kubby.exe and node.exe).

### Upgrade

Run the new `KubbySetup.exe`. It closes the running instance, overwrites the old install, and keeps your data.

### Uninstall

Control Panel → Programs and Features → Kubby → Uninstall. Or use the **Uninstall Kubby** shortcut in Start Menu.

User data in `%LOCALAPPDATA%\Kubby\` is kept. Delete it manually if you want a clean removal.

## Installation (Docker / Linux / NAS)

Supports **amd64** and **arm64**. Works on Synology, QNAP, Unraid, and any Linux server.

### Docker Compose (recommended)

```yaml
services:
  kubby:
    image: ghcr.io/lanceli93/kubby:latest
    ports:
      - "8665:8665"
    volumes:
      - kubby-data:/data
      - /path/to/your/movies:/media
    restart: unless-stopped

volumes:
  kubby-data:
```

```bash
docker compose up -d
```

Open `http://<your-server-ip>:8665`.

### Docker CLI

```bash
docker run -d \
  --name kubby \
  -p 8665:8665 \
  -v kubby-data:/data \
  -v /path/to/your/movies:/media \
  --restart unless-stopped \
  ghcr.io/lanceli93/kubby:latest
```

### Volumes

| Mount | Purpose |
|-------|---------|
| `/data` | Database, config, logs, metadata (persist this!) |
| `/media` | Your media library folders (read-write, Kubby writes NFO/poster files here) |

### Update

```bash
docker compose pull && docker compose up -d
```

### Build image locally

```bash
git clone <repo> && cd kubby
docker build -t kubby .
docker run -d -p 8665:8665 -v kubby-data:/data kubby
```

## Build from source

### Prerequisites

- Node.js 22+
- Go 1.25+
- npm

### Package

```bash
npm install
npx tsx scripts/package.ts                       # macOS → Kubby.dmg
npx tsx scripts/package.ts --platform win-x64    # Windows → KubbySetup.exe
```

Each package (~80-90 MB) contains:
- Go launcher (system tray + process management)
- Node.js runtime
- ffprobe binary
- Next.js standalone server

Add `--skip-build` to skip Next.js rebuild, `--skip-download` to reuse cached binaries. Windows can be cross-built from macOS (native modules are automatically swapped).

### Cross-platform packaging

```bash
npx tsx scripts/package.ts --platform darwin-arm64   # macOS Apple Silicon
npx tsx scripts/package.ts --platform darwin-x64     # macOS Intel
npx tsx scripts/package.ts --platform win-x64        # Windows
```

## Tech stack

| Layer | Technology |
|-------|-----------|
| Framework | Next.js 16 (App Router) + TypeScript |
| UI | shadcn/ui + Tailwind CSS v4 |
| Database | SQLite (better-sqlite3, WAL mode) + Drizzle ORM |
| Auth | NextAuth.js v5 (Credentials + JWT) |
| Launcher | Go (getlantern/systray) |

## License

GPL-2.0
