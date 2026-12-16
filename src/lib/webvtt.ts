/**
 * Minimal client-side WebVTT parser for the player's subtitle overlay.
 * We render cues ourselves (timed by the playback session's real time) instead
 * of using native <track>, because HLS sessions restart at the seek point and
 * video.currentTime is not the real file time.
 */

export interface VttCue {
  start: number;
  end: number;
  text: string;
}

// hh:mm:ss.mmm or mm:ss.mmm (comma accepted as a lenient decimal separator)
const TIMESTAMP_RE = /^(?:(\d+):)?(\d{1,2}):(\d{1,2})[.,](\d{1,3})$/;

function parseTimestamp(s: string): number | null {
  const m = TIMESTAMP_RE.exec(s.trim());
  if (!m) return null;
  const h = m[1] ? parseInt(m[1], 10) : 0;
  const min = parseInt(m[2], 10);
  const sec = parseInt(m[3], 10);
  const ms = parseInt(m[4].padEnd(3, "0"), 10);
  return h * 3600 + min * 60 + sec + ms / 1000;
}

const ENTITIES: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&nbsp;": "\u00A0",
  "&lrm;": "\u200E",
  "&rlm;": "\u200F",
  "&quot;": "\"",
  "&#39;": "'",
};

function cleanText(raw: string): string {
  return raw
    // Strip markup: <i>, </b>, <c.yellow>, <v Speaker>, <ruby>, <00:01.000> timestamps
    .replace(/<[^>]*>/g, "")
    .replace(/&(?:amp|lt|gt|nbsp|lrm|rlm|quot|#39);/g, (e) => ENTITIES[e] ?? e)
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0)
    .join("\n");
}

export function parseVtt(input: string): VttCue[] {
  const text = input.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const blocks = text.split(/\n{2,}/);
  const cues: VttCue[] = [];

  for (const block of blocks) {
    const lines = block.split("\n");
    // Find the timing line (cue identifier may precede it)
    const timingIdx = lines.findIndex((l) => l.includes("-->"));
    if (timingIdx === -1) continue; // WEBVTT header, NOTE, STYLE, REGION blocks
    const first = lines[0].trim();
    if (timingIdx > 0 && /^(NOTE|STYLE|REGION)(\s|$)/.test(first)) continue;

    const [left, right] = lines[timingIdx].split("-->");
    const start = parseTimestamp(left);
    // Cue settings (line:90% align:center ...) follow the end timestamp
    const end = parseTimestamp((right ?? "").trim().split(/\s+/)[0] ?? "");
    if (start === null || end === null || end <= start) continue;

    const body = cleanText(lines.slice(timingIdx + 1).join("\n"));
    if (!body) continue;
    cues.push({ start, end, text: body });
  }

  cues.sort((a, b) => a.start - b.start || a.end - b.end);
  return cues;
}

/** Cues active at time t (start <= t < end). Cues may overlap. */
export function activeCuesAt(cues: VttCue[], t: number): VttCue[] {
  // Binary search for the first cue with start > t; every active cue is before it.
  let lo = 0, hi = cues.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (cues[mid].start <= t) lo = mid + 1; else hi = mid;
  }
  const out: VttCue[] = [];
  for (let i = lo - 1; i >= 0; i--) {
    const c = cues[i];
    if (c.end > t) out.push(c);
    // Long cues can still be active far back; cap the backward scan for perf.
    if (lo - 1 - i > 50) break;
  }
  return out.reverse();
}
