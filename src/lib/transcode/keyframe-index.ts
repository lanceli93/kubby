import { execFile } from "child_process";

const getFfprobe = () => process.env.FFPROBE_PATH || "ffprobe";

/**
 * The key frame a jump to `seconds` starts decoding from, in times of the film.
 * Reads one packet, not the file. Landing on it shows a picture at once: up to
 * a place in the middle, everything since that frame has to be decoded first.
 */
export function keyframeBefore(filePath: string, seconds: number): Promise<number | null> {
  return new Promise((resolve) => {
    execFile(
      getFfprobe(),
      ["-v", "error", "-select_streams", "v:0", "-read_intervals", `${seconds.toFixed(3)}%+#1`, "-show_entries", "packet=pts_time,flags:format=start_time", "-of", "json", filePath],
      { timeout: 4000, windowsHide: true, maxBuffer: 1024 * 1024 },
      (error, stdout) => {
        try {
          if (error) throw error;
          const probe = JSON.parse(stdout) as ProbeJson;
          const packet = probe.packets?.[0];
          const start = parseFloat(probe.format?.start_time ?? "") || 0;
          const at = parseFloat(packet?.pts_time ?? "") - (Math.abs(start) > 0.05 ? start : 0);
          resolve(packet?.flags?.[0] === "K" && at >= 0 && at <= seconds + 0.05 ? at : null);
        } catch {
          resolve(null);
        }
      },
    );
  });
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
  const ffprobePath = getFfprobe();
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
