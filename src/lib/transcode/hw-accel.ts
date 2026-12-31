import { execFile } from "child_process";
import { getFfmpegPath } from "@/lib/paths";

export interface EncoderConfig {
  name: string;
  hwaccel?: string;
  qualityArgs: string[];
  isHardware: boolean;
}

// Codecs that NVDEC can hardware-decode efficiently
const NVDEC_SUPPORTED_CODECS = new Set([
  "h264", "hevc", "h265", "vp8", "vp9", "av1",
  "mpeg1video", "mpeg2video",
]);

/** Check if NVDEC can hardware-decode this codec (mpeg4/divx/wmv etc. → false) */
export function isNvdecSupported(videoCodec: string | null | undefined): boolean {
  if (!videoCodec) return false;
  return NVDEC_SUPPORTED_CODECS.has(videoCodec.toLowerCase());
}

/** Resolution-based bitrate tiers: upper limits, quality decides below them. Meant for a home network. */
export function getResolutionBitrate(outputWidth: number): { maxrate: string; bufsize: string } {
  const m = outputWidth <= 854 ? 3 : outputWidth <= 1280 ? 6 : outputWidth <= 1920 ? 12 : outputWidth <= 2560 ? 20 : 40;
  return { maxrate: `${m}M`, bufsize: `${m * 2}M` };
}

const LIBX264_CONFIG: EncoderConfig = {
  name: "libx264",
  qualityArgs: ["-preset", "superfast", "-crf", "21", "-pix_fmt", "yuv420p"],
  isHardware: false,
};

/** Best first. Being listed by ffmpeg only means it was built in, so each has to encode something to count. */
const HARDWARE: EncoderConfig[] = [
  { name: "h264_videotoolbox", qualityArgs: ["-q:v", "65", "-pix_fmt", "yuv420p"], isHardware: true },
  // the pixel format is left to the filters: with CUDA the frames never leave the card
  { name: "h264_nvenc", hwaccel: "cuda", qualityArgs: ["-preset", "p4", "-rc", "vbr", "-cq", "21", "-b:v", "0", "-forced-idr", "1"], isHardware: true },
  { name: "h264_qsv", qualityArgs: ["-preset", "veryfast", "-global_quality", "21", "-pix_fmt", "nv12", "-forced_idr", "1"], isHardware: true },
  { name: "h264_amf", qualityArgs: ["-quality", "balanced", "-rc", "cqp", "-qp_i", "21", "-qp_p", "23", "-pix_fmt", "yuv420p", "-forced_idr", "1"], isHardware: true },
];

export function getLibx264Config(): EncoderConfig {
  return LIBX264_CONFIG;
}

const run = (args: string[], timeout: number) =>
  new Promise<string | null>((resolve) => {
    execFile(getFfmpegPath(), args, { timeout, windowsHide: true, maxBuffer: 4 * 1024 * 1024 }, (error, stdout) => resolve(error ? null : stdout));
  });

async function detect(): Promise<EncoderConfig | null> {
  const listed = await run(["-hide_banner", "-encoders"], 10_000);
  if (listed === null) return null;
  for (const config of HARDWARE) {
    if (!listed.includes(config.name)) continue;
    const works = await run(
      ["-v", "error", ...(config.hwaccel ? ["-init_hw_device", config.hwaccel] : []), "-f", "lavfi", "-i", "color=s=640x360:r=24:d=0.3", "-vf", "format=yuv420p", "-c:v", config.name, ...config.qualityArgs, "-maxrate", "6M", "-bufsize", "12M", "-f", "null", "-"],
      10_000,
    );
    if (works !== null) return config;
  }
  return LIBX264_CONFIG;
}

const KEY = "__kubby_encoder__";

/** The encoder this machine really has, found out once; null = there is no ffmpeg. */
export function pickEncoder(): Promise<EncoderConfig | null> {
  const g = globalThis as Record<string, unknown>;
  return (g[KEY] ??= detect().then((config) => {
    if (config) console.log(`[transcode] encoder: ${config.name}`);
    else delete g[KEY]; // may be installed later
    return config;
  })) as Promise<EncoderConfig | null>;
}
