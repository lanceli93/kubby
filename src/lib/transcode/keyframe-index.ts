import { execFile } from "child_process";
import fs from "fs";

// Keyframe timestamp index for direct-play seek snapping.
// Precise seeks force the browser to decode every frame from the previous
// keyframe — for 8K HEVC with 6s GOPs that's 2-3s per seek. Snapping the
// seek target to a keyframe makes the browser decode a single frame instead.
// The scan is demux-only (no decoding): ~1.7s for a 900MB file, I/O bound.

interface KeyframeCacheEntry {
  mtimeMs: number;
  size: number;
  promise: Promise<number[] | null>;
}

interface KeyframeCacheGlobal {
  __kubbyKeyframeCache?: Map<string, KeyframeCacheEntry>;
}

function getCache(): Map<string, KeyframeCacheEntry> {
  const g = globalThis as KeyframeCacheGlobal;
  if (!g.__kubbyKeyframeCache) {
    g.__kubbyKeyframeCache = new Map();
  }
  return g.__kubbyKeyframeCache;
}

function scanKeyframes(filePath: string): Promise<number[] | null> {
  const ffprobePath = process.env.FFPROBE_PATH || "ffprobe";
  return new Promise((resolve) => {
    try {
      execFile(
        ffprobePath,
        [
          "-v", "error",
          "-select_streams", "v:0",
          "-show_entries", "packet=pts_time,flags",
          "-of", "csv=p=0",
          filePath,
        ],
        { timeout: 180000, maxBuffer: 256 * 1024 * 1024 },
        (error, stdout) => {
          if (error) {
            console.warn(`[keyframes] ffprobe failed for ${filePath}:`, error.message);
            resolve(null);
            return;
          }
          const keyframes: number[] = [];
          for (const line of stdout.split("\n")) {
            const comma = line.indexOf(",");
            if (comma === -1 || line[comma + 1] !== "K") continue;
            const pts = parseFloat(line.slice(0, comma));
            if (!isNaN(pts)) keyframes.push(pts);
          }
          keyframes.sort((a, b) => a - b);
          resolve(keyframes.length > 0 ? keyframes : null);
        }
      );
    } catch (err) {
      console.warn(`[keyframes] ffprobe spawn failed:`, (err as Error).message);
      resolve(null);
    }
  });
}

export function getKeyframeIndex(filePath: string): Promise<number[] | null> {
  const cache = getCache();

  // Stat the file so a swapped source (same path, different content) re-probes
  // instead of returning stale keyframes — otherwise seeks snap to the old
  // file's keyframes and land in the wrong place.
  let mtimeMs = 0;
  let size = 0;
  try {
    const stat = fs.statSync(filePath);
    mtimeMs = stat.mtimeMs;
    size = stat.size;
  } catch {
    // File gone/unreadable — fall through to scan, which resolves to null.
  }

  const cached = cache.get(filePath);
  if (cached && cached.mtimeMs === mtimeMs && cached.size === size) {
    return cached.promise;
  }

  const promise = scanKeyframes(filePath);
  cache.set(filePath, { mtimeMs, size, promise });
  // Drop failed scans so a transient error doesn't poison the cache
  promise.then((result) => {
    if (!result && cache.get(filePath)?.promise === promise) {
      cache.delete(filePath);
    }
  });
  return promise;
}

// ─── Remux start prediction ──────────────────────────────────────────────────
// An HLS remux (video stream copy) started with input `-ss T` can't cut mid-GOP:
// ffmpeg's demuxer seek lands on a keyframe at or before T and the output's
// time 0 is that GOP's first presented frame — up to a whole GOP before T. The
// client maps HLS time → movie time with an offset, so it needs that real
// start, not T. We replicate the seek instead of changing ffmpeg's args
// (verified against ffmpeg 7.1 on mkv/mp4, h264/hevc, with/without B-frames,
// audio copy/transcode/none, TS and fMP4 HLS — the audio handling and segment
// type don't affect where video starts):
// - ffmpeg seeks to T + format start_time, minus 3/23s when a stream has
//   B-frames (video_delay) and the demuxer can't seek by pts (the "dts
//   heuristic" in ffmpeg_demux.c).
// - matroska/webm: lands on the last keyframe whose pts <= that target.
// - mov/mp4 (seeks by pts, no heuristic): lands on the last GOP whose earliest
//   pts (open-GOP HEVC leading frames sit before the keyframe) <= target.
// - Output time 0 = the earliest pts in the landed GOP.
// Other demuxers (mpegts binary-searches and drops to the next keyframe, AVI
// has no pts) aren't predictable enough — return null so callers fall back to T.

const DTS_HEURISTIC_SECONDS = 3 / 23;
// Look back far enough to cover long GOPs; look ahead so the next GOP's leading
// frames are seen (mov picks GOPs by their earliest pts, which can be < kf pts).
const PREDICT_LOOKBEHIND_SECONDS = 30;
const PREDICT_LOOKAHEAD_SECONDS = 10;

interface GopInfo {
  keyframePts: number;
  minPts: number;
}

interface ProbeJson {
  packets?: { pts_time?: string; flags?: string }[];
  streams?: { has_b_frames?: number }[];
  format?: { format_name?: string; start_time?: string };
}

function probeWindow(filePath: string, from: number, to: number, timeoutMs: number): Promise<ProbeJson | null> {
  const ffprobePath = process.env.FFPROBE_PATH || "ffprobe";
  return new Promise((resolve) => {
    try {
      execFile(
        ffprobePath,
        [
          "-v", "error",
          // Match ffmpeg's analysis limits so has_b_frames comes out the same
          "-analyzeduration", "10M", "-probesize", "10M",
          "-select_streams", "v:0",
          "-read_intervals", `${from}%${to}`,
          "-show_entries", "packet=pts_time,flags:stream=has_b_frames:format=format_name,start_time",
          "-of", "json",
          filePath,
        ],
        { timeout: timeoutMs, maxBuffer: 64 * 1024 * 1024 },
        (error, stdout) => {
          if (error) {
            console.warn(`[keyframes] window probe failed for ${filePath}:`, error.message);
            resolve(null);
            return;
          }
          try {
            resolve(JSON.parse(stdout) as ProbeJson);
          } catch {
            resolve(null);
          }
        }
      );
    } catch (err) {
      console.warn(`[keyframes] ffprobe spawn failed:`, (err as Error).message);
      resolve(null);
    }
  });
}

/**
 * Predict the source time at which a video-stream-copy HLS session started with
 * `-ss seekToSeconds` actually begins (output time 0). Probes only a small
 * window around the target (~100ms, no full-file scan). Returns null when the
 * container's seek behavior isn't modeled or the probe fails/times out.
 */
export async function predictRemuxStart(
  filePath: string,
  seekToSeconds: number,
  timeoutMs = 3000,
): Promise<number | null> {
  if (seekToSeconds <= 0) return 0;

  const from = Math.max(0, seekToSeconds - PREDICT_LOOKBEHIND_SECONDS);
  const probe = await probeWindow(filePath, from, seekToSeconds + PREDICT_LOOKAHEAD_SECONDS, timeoutMs);
  if (!probe?.packets || !probe.format) return null;

  const formatName = probe.format.format_name ?? "";
  const isMatroska = formatName.includes("matroska");
  const isMov = formatName.startsWith("mov");
  if (!isMatroska && !isMov) return null;

  // Group packets (demux/decode order) into GOPs starting at each keyframe
  const gops: GopInfo[] = [];
  for (const p of probe.packets) {
    const pts = parseFloat(p.pts_time ?? "");
    if (isNaN(pts)) continue;
    if (p.flags?.[0] === "K") {
      gops.push({ keyframePts: pts, minPts: pts });
    } else if (gops.length > 0) {
      const g = gops[gops.length - 1];
      if (pts < g.minPts) g.minPts = pts;
    }
  }
  if (gops.length === 0) return null;

  const startTime = parseFloat(probe.format.start_time ?? "");
  let target = seekToSeconds + (isNaN(startTime) ? 0 : startTime);
  const hasVideoDelay = (probe.streams?.[0]?.has_b_frames ?? 0) > 0;
  if (isMatroska && hasVideoDelay) target -= DTS_HEURISTIC_SECONDS;

  // Tiny epsilon: ffmpeg compares in integer time bases, we in parsed decimals
  const EPS = 1e-6;
  let landed: GopInfo | null = null;
  for (const g of gops) {
    const key = isMov ? g.minPts : g.keyframePts;
    if (key <= target + EPS && (!landed || key >= (isMov ? landed.minPts : landed.keyframePts))) {
      landed = g;
    }
  }

  if (!landed) {
    // Target precedes every keyframe in the window. Only trustworthy when the
    // window reaches the file start (seek clamps to the first keyframe);
    // otherwise the GOP is longer than our lookbehind — give up.
    if (from > 0) return null;
    landed = gops[0];
  }
  return Math.max(0, landed.minPts);
}
