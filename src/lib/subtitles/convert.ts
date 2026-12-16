import fs from "fs/promises";
import path from "path";
import crypto from "crypto";
import { execFile } from "child_process";
import { getFfmpegPath, getSubtitleCacheDir, isPathInside } from "@/lib/paths";
import type { ResolvedSubtitleTrack } from "./types";

// Embedded extraction has to read through the whole container, which for a
// large MKV can take tens of seconds. Generous, but bounded.
const FFMPEG_TIMEOUT_MS = 5 * 60 * 1000;

// Coalesce concurrent conversions of the same cache key. On globalThis so it
// survives Next.js dev hot reload (same pattern as transcode-manager).
const INFLIGHT_KEY = "__kubby_subtitle_inflight__";
function inflight(): Map<string, Promise<string>> {
  const g = globalThis as Record<string, unknown>;
  if (!g[INFLIGHT_KEY]) g[INFLIGHT_KEY] = new Map<string, Promise<string>>();
  return g[INFLIGHT_KEY] as Map<string, Promise<string>>;
}

function runFfmpeg(args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile(
      getFfmpegPath(),
      args,
      { timeout: FFMPEG_TIMEOUT_MS, killSignal: "SIGKILL", windowsHide: true, maxBuffer: 4 * 1024 * 1024 },
      (err, _stdout, stderr) => {
        if (err) {
          const msg = String(stderr || "").trim().split(/\r?\n/).slice(-3).join(" | ");
          reject(new Error(`ffmpeg subtitle conversion failed: ${msg || err.message}`));
        } else {
          resolve();
        }
      }
    );
  });
}

/**
 * Decode subtitle bytes to a JS string. BOMs win (UTF-8 / UTF-16LE / UTF-16BE);
 * otherwise strict UTF-8, falling back to GB18030 — by far the most common
 * legacy encoding for Chinese .srt/.ass (and a superset of GBK/GB2312).
 */
export function decodeSubtitleBytes(buf: Buffer): string {
  if (buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) {
    return new TextDecoder("utf-8").decode(buf.subarray(3));
  }
  if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) {
    return new TextDecoder("utf-16le").decode(buf.subarray(2));
  }
  if (buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff) {
    return new TextDecoder("utf-16be").decode(buf.subarray(2));
  }
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buf);
  } catch {
    return new TextDecoder("gb18030").decode(buf);
  }
}

function tmpSuffix(): string {
  return `${process.pid}-${crypto.randomBytes(4).toString("hex")}`;
}

/** Remove superseded cache files for the same track/disc (older source mtime/size). */
async function pruneStale(dir: string, prefix: string, keep: string): Promise<void> {
  try {
    for (const name of await fs.readdir(dir)) {
      if (name.startsWith(prefix) && name.endsWith(".vtt") && name !== keep) {
        await fs.rm(path.join(dir, name), { force: true }).catch(() => {});
      }
    }
  } catch {
    // ignore
  }
}

async function convert(
  track: ResolvedSubtitleTrack,
  videoPath: string,
  outDir: string,
  outName: string,
  stalePrefix: string
): Promise<string> {
  await fs.mkdir(outDir, { recursive: true });
  const finalPath = path.join(outDir, outName);
  const tmpOut = path.join(outDir, `.tmp-${tmpSuffix()}.vtt`);
  let tmpSrc: string | null = null;

  try {
    if (track.source === "external") {
      // Re-encode to clean UTF-8 ourselves (rather than ffmpeg -sub_charenc,
      // which depends on the ffmpeg build having iconv). Same extension so
      // ffmpeg picks the right demuxer.
      const text = decodeSubtitleBytes(await fs.readFile(track.filePath));
      tmpSrc = path.join(outDir, `.tmp-${tmpSuffix()}.src.${track.format}`);
      await fs.writeFile(tmpSrc, text, "utf-8");
      await runFfmpeg(["-nostdin", "-y", "-loglevel", "error", "-i", tmpSrc, "-f", "webvtt", tmpOut]);
    } else {
      await runFfmpeg([
        "-nostdin", "-y", "-loglevel", "error",
        "-i", videoPath,
        "-map", `0:${track.streamIndex}`,
        "-f", "webvtt", tmpOut,
      ]);
    }
    await fs.rename(tmpOut, finalPath);
  } finally {
    await fs.rm(tmpOut, { force: true }).catch(() => {});
    if (tmpSrc) await fs.rm(tmpSrc, { force: true }).catch(() => {});
  }

  await pruneStale(outDir, stalePrefix, outName);
  return finalPath;
}

/**
 * Return the path of a cached WebVTT rendition of `track`, converting on a
 * miss. The cache name embeds the source file's mtime + size, so editing a
 * sidecar (or replacing the video) invalidates it automatically.
 */
export async function getSubtitleVttPath(
  movieId: string,
  discNumber: number,
  videoPath: string,
  track: ResolvedSubtitleTrack
): Promise<string> {
  if (!track.supported) throw new Error("Unsupported subtitle track");
  const sourcePath = track.source === "external" ? track.filePath : videoPath;
  const st = await fs.stat(sourcePath);

  const root = getSubtitleCacheDir();
  const outDir = path.join(root, movieId);
  if (!isPathInside(outDir, root)) throw new Error("Invalid movie id");
  const stalePrefix = `${track.id}-d${discNumber}-`;
  const outName = `${stalePrefix}${Math.floor(st.mtimeMs)}-${st.size}.vtt`;
  const finalPath = path.join(outDir, outName);

  try {
    await fs.access(finalPath);
    return finalPath;
  } catch {
    // cache miss
  }

  const key = finalPath;
  const map = inflight();
  let pending = map.get(key);
  if (!pending) {
    pending = convert(track, videoPath, outDir, outName, stalePrefix).finally(() => map.delete(key));
    map.set(key, pending);
  }
  return pending;
}

/** Drop a movie's converted subtitles (movie delete / library teardown). */
export async function removeSubtitleCache(movieId: string): Promise<void> {
  const root = getSubtitleCacheDir();
  const dir = path.join(root, movieId);
  if (!movieId || !isPathInside(dir, root)) return;
  await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
}
