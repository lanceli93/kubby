import type { AudioTrack, PlaybackSource } from "@/lib/playback/types";

// How to play a file in this browser. Best first: the file as it is, its picture
// in another container, a conversion.

export interface Choice {
  mode: "direct" | "remux" | "transcode";
  audioCopy: boolean;
}

const hex = (n: number) => n.toString(16).padStart(2, "0");
const two = (n: number) => String(n).padStart(2, "0");

export function videoCodec(v: PlaybackSource["video"]): string | null {
  const profile = (v.profile ?? "").toLowerCase();
  switch (v.codec) {
    case "h264": {
      const p = profile.includes("4:4:4") ? "f400" : profile.includes("4:2:2") ? "7a00" : profile.includes("high 10") || v.bitDepth > 8 ? "6e00" : profile.includes("baseline") ? "42e0" : profile === "main" ? "4d40" : "6400";
      return `avc1.${p}${hex(v.level && v.level > 0 ? v.level : 40)}`;
    }
    case "hevc":
    case "h265": {
      const level = v.level && v.level > 0 ? v.level : 120;
      if (profile.startsWith("rext") || v.chroma !== "420") return `hvc1.4.10.L${level}.9E.8`;
      return v.bitDepth > 8 ? `hvc1.2.4.L${level}.B0` : `hvc1.1.6.L${level}.B0`;
    }
    case "av1":
      return `av01.0.${two(v.level && v.level > 0 ? v.level : 8)}M.${two(v.bitDepth > 8 ? 10 : 8)}`;
    case "vp9":
      return v.bitDepth > 8 ? "vp09.02.41.10" : "vp09.00.41.08";
    case "vp8":
      return "vp8";
    default:
      return null;
  }
}

function audioCodec(a: AudioTrack): string | null {
  if (a.codec === "aac") return /he-aac/i.test(a.profile ?? "") ? "mp4a.40.5" : "mp4a.40.2";
  return { mp3: "mp3", opus: "opus", vorbis: "vorbis", flac: "flac", ac3: "ac-3", eac3: "ec-3" }[a.codec] ?? null;
}

// Matroska is missing on purpose, though Chrome takes it: its first jump reads
// the index at the end of the file, and a second jump that interrupts this
// leaves it without one. From then on it looks for every place by reading the
// file up to there, minutes in a large one. A pipe is as quick and does not.
const CONTAINER: Record<string, string> = {
  mp4: "video/mp4",
  m4v: "video/mp4",
  mov: "video/mp4", // the same boxes
  webm: "video/webm",
};

export function choose(source: PlaybackSource, track: AudioTrack | null, o: { smaller: boolean; avoid: ReadonlySet<Choice["mode"]> }): Choice {
  if (!source.encoder) return { mode: "direct", audioCopy: true };
  const v = videoCodec(source.video);
  const a = track && audioCodec(track);
  const container = CONTAINER[source.container];
  const probe = document.createElement("video");
  const pipes = (type: string) => typeof MediaSource !== "undefined" && MediaSource.isTypeSupported(type);
  const audioCopy = !!a && a !== "vorbis" && (pipes(`audio/mp4; codecs="${a}"`) || pipes(`video/mp4; codecs="${a}"`)); // Firefox knows FLAC by the second only

  if (!o.smaller) {
    // <video> plays the first sound track there is, and offers no way to another
    const itsOwnTrack = !track || track.index === source.audio[0]?.index;
    if (!o.avoid.has("direct") && container && v && (!track || a) && itsOwnTrack && probe.canPlayType(`${container}; codecs="${[v, a].filter(Boolean).join(",")}"`)) return { mode: "direct", audioCopy: true };
    if (!o.avoid.has("remux") && v && v !== "vp8" && pipes(`video/mp4; codecs="${v}"`)) return { mode: "remux", audioCopy };
  }
  return { mode: "transcode", audioCopy };
}
