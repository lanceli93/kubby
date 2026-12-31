// Small media made with ffmpeg: the same on every machine, no downloads, no real titles.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

/** Raise it when the media below changes, so old sets are made again. */
const VERSION = "2";

/** What every domain must show, and nothing else. The names say where an item belongs. */
export const EXPECT = {
  films: ["Film Direct", "Film Matroska", "Film Convert"],
  show: "Show Alpha",
  episodes: ["First Light", "Second Wind", "Third Rail"],
  photos: ["photo-red.jpg", "photo-green.jpg", "photo-blue.jpg"],
  photoVideos: ["video-h264.mp4", "video-h264.mov", "video-mpeg4.mov", "video-hevc.mov"],
  album: "Album Omega",
  tracks: ["Track One", "Track Two"],
  actor: "Ada Example",
  subtitle: "Subtitle line at ten seconds",
};

const ff = (...args) => execFileSync(process.env.FFMPEG_PATH || "ffmpeg", ["-v", "error", "-y", ...args], { stdio: ["ignore", "ignore", "inherit"] });
const picture = (seconds, size = "640x360") => ["-f", "lavfi", "-i", `testsrc2=size=${size}:rate=24:duration=${seconds}`];
const sound = (seconds, hz = 440) => ["-f", "lavfi", "-i", `sine=frequency=${hz}:duration=${seconds}`];
const h264 = ["-c:v", "libx264", "-preset", "veryfast", "-g", "48", "-pix_fmt", "yuv420p"];

export function makeMedia(root) {
  const stamp = path.join(root, "version");
  if (fs.existsSync(stamp) && fs.readFileSync(stamp, "utf8") === VERSION) return false;
  fs.rmSync(root, { recursive: true, force: true });
  const dir = (...p) => { const d = path.join(root, ...p); fs.mkdirSync(d, { recursive: true }); return d; };
  const still = (file, color, size) => ff("-f", "lavfi", "-i", `color=${color}:size=${size}`, "-frames:v", "1", file);

  const film = (title, year, color, make) => {
    const d = dir("films", `${title} (${year})`);
    make(path.join(d, `${title} (${year})`), d);
    still(path.join(d, "poster.jpg"), color, "400x600");
    still(path.join(d, "fanart.jpg"), color, "1280x720");
    fs.writeFileSync(path.join(d, "movie.nfo"), `<?xml version="1.0" encoding="UTF-8"?><movie><title>${title}</title><year>${year}</year><plot>Made by verify-kubby.</plot><genre>Test</genre><actor><name>${EXPECT.actor}</name><role>Tester</role></actor></movie>`);
  };
  film("Film Direct", 2001, "darkred", (f) => ff(...picture(120), ...sound(120), ...h264, "-c:a", "aac", "-movflags", "+faststart", `${f}.mp4`));
  film("Film Matroska", 2002, "darkgreen", (f, d) => {
    const srt = path.join(d, "s.srt");
    fs.writeFileSync(srt, `1\n00:00:08,000 --> 00:00:40,000\n${EXPECT.subtitle}\n`);
    // Two sound tracks, AC3 5.1 first: browsers cannot play it, so the server has to convert the sound
    ff(...picture(120), ...sound(120), ...sound(120, 880), "-i", srt, "-map", "0:v", "-map", "1:a", "-map", "2:a", "-map", "3:s", ...h264,
      "-c:a:0", "ac3", "-ac:a:0", "6", "-c:a:1", "aac", "-c:s", "srt", "-metadata:s:a:0", "language=eng", "-metadata:s:a:1", "language=jpn", "-metadata:s:s:0", "language=eng", `${f}.mkv`);
    fs.rmSync(srt);
  });
  film("Film Convert", 2003, "darkblue", (f) => ff(...picture(120), ...sound(120), "-c:v", "mpeg4", "-q:v", "5", "-c:a", "libmp3lame", `${f}.avi`));

  const show = dir("tv", `${EXPECT.show} (2010)`);
  still(path.join(show, "poster.jpg"), "purple", "400x600");
  still(path.join(show, "fanart.jpg"), "purple", "1280x720");
  fs.writeFileSync(path.join(show, "tvshow.nfo"), `<?xml version="1.0" encoding="UTF-8"?><tvshow><title>${EXPECT.show}</title><year>2010</year><plot>Made by verify-kubby.</plot></tvshow>`);
  EXPECT.episodes.forEach((title, i) => {
    const season = i < 2 ? 1 : 2, episode = i < 2 ? i + 1 : 1, name = `${EXPECT.show} S0${season}E0${episode}`;
    const f = path.join(dir("tv", `${EXPECT.show} (2010)`, `Season 0${season}`), name);
    ff(...picture(60), ...sound(60), ...h264, "-c:a", "aac", `${f}.${i === 1 ? "mkv" : "mp4"}`);
    fs.writeFileSync(`${f}.nfo`, `<?xml version="1.0" encoding="UTF-8"?><episodedetails><title>${title}</title><season>${season}</season><episode>${episode}</episode></episodedetails>`);
  });

  // No NFO and no pictures: what TMDB is asked for (fake-tmdb.mjs answers)
  for (const n of [1, 2]) ff(...picture(5), ...h264, path.join(dir("tv-online", "Show Beta (2015)", "Season 01"), `Show Beta S01E0${n}.mp4`));

  const photos = dir("photos");
  for (const name of EXPECT.photos) still(path.join(photos, name), name.match(/-(\w+)\./)[1], "1600x1067");
  const clip = [...picture(8), ...sound(8)];
  ff(...clip, ...h264, "-c:a", "aac", path.join(photos, "video-h264.mp4"));
  ff(...clip, ...h264, "-c:a", "aac", path.join(photos, "video-h264.mov"));
  ff(...clip, "-c:v", "mpeg4", "-q:v", "5", "-c:a", "aac", path.join(photos, "video-mpeg4.mov"));
  ff(...clip, "-c:v", "libx265", "-preset", "ultrafast", "-x265-params", "log-level=error", "-pix_fmt", "yuv420p", "-tag:v", "hvc1", "-c:a", "aac", path.join(photos, "video-hevc.mov"));

  const album = dir("music", "Band Sigma", EXPECT.album);
  still(path.join(album, "cover.jpg"), "orange", "600x600");
  EXPECT.tracks.forEach((title, i) => ff(...sound(30, 330 + i * 110), "-c:a", "libmp3lame", "-metadata", `title=${title}`, "-metadata", `track=${i + 1}`, "-metadata", `album=${EXPECT.album}`, "-metadata", "artist=Band Sigma", "-metadata", "album_artist=Band Sigma", path.join(album, `0${i + 1} ${title}.mp3`)));

  fs.writeFileSync(stamp, VERSION);
  return true;
}
