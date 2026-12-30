import type { PlaybackDecision } from "./playback-decider";
import type { EncoderConfig } from "./hw-accel";
import { getLibx264Config, getResolutionBitrate } from "./hw-accel";
import { videoPath } from "./video-filters";

interface BuildArgs {
  inputPath: string;
  outputDir: string;
  decision: PlaybackDecision;
  seekToSeconds?: number;
  encoderConfig?: EncoderConfig;
  maxWidth?: number;
  sourceVideoCodec?: string | null;
  sourceVideoWidth?: number | null;
}

export function buildFfmpegArgs({ inputPath, outputDir, decision, seekToSeconds, encoderConfig, maxWidth, sourceVideoCodec, sourceVideoWidth }: BuildArgs): string[] {
  const args: string[] = [];
  const copiesVideo = decision.videoAction === "copy";
  const isHevcCopy = copiesVideo && /^(hevc|h265)$/i.test(sourceVideoCodec ?? "");
  // MPEG-TS segments only carry H.264; HEVC, AV1 and VP9 need fragmented MP4
  const fmp4 = copiesVideo && !/^(h264|avc)$/i.test(sourceVideoCodec ?? "h264");
  const encoder = encoderConfig ?? getLibx264Config();
  const video = copiesVideo ? null : videoPath({ encoder, codec: sourceVideoCodec ?? null, width: sourceVideoWidth ?? 0, maxWidth: maxWidth ?? 0, hdr: null });

  // Fix timestamps and discard corrupt frames (helps AVI/MPEG4 containers
  // that lack proper timestamps or produce garbage after imprecise seeking)
  args.push("-fflags", "+genpts+discardcorrupt");

  // Increase analysis limits for containers with poor headers (AVI, WMV, etc.)
  args.push("-analyzeduration", "10M", "-probesize", "10M");

  // Fast input seeking (before -i)
  if (seekToSeconds && seekToSeconds > 0) {
    args.push("-ss", String(seekToSeconds));
  }

  // Hardware acceleration input flags (before -i)
  if (video) args.push(...video.input);

  // Left to choose, ffmpeg adds a text subtitle as a second playlist, and players stop at it
  args.push("-i", inputPath, "-map", "0:v:0", "-map", "0:a:0?", "-sn", "-dn");

  // Normalize output timestamps from 0 after seeking
  if (seekToSeconds && seekToSeconds > 0) {
    args.push("-start_at_zero");
  }

  // Video codec
  if (decision.videoAction === "copy") {
    args.push("-c:v", "copy");
    // Apple HLS requires hvc1 tag for HEVC (FFmpeg defaults to hev1)
    if (isHevcCopy) {
      args.push("-tag:v", "hvc1");
    }
  } else {
    args.push("-vf", video!.filters, "-c:v", encoder.name, ...encoder.qualityArgs);

    // Force IDR keyframes every 2s (first at t=0) so HLS playback begins
    // immediately without black/corrupt frames, and segments stay short.
    // Without this, hardware encoders default to ~250-frame GOPs (8.3s @30fps),
    // which makes segments oversized and seeking coarse.
    args.push("-force_key_frames", "expr:gte(t,n_forced*2)");

    const { maxrate, bufsize } = getResolutionBitrate(video!.width);
    args.push("-maxrate", maxrate, "-bufsize", bufsize);
  }

  // Audio codec
  if (decision.audioAction === "none") {
    args.push("-an");
  } else if (decision.audioAction === "copy") {
    args.push("-c:a", "copy");
  } else {
    // "5.1(side)", what most AC3 has, becomes an AAC layout browsers refuse
    args.push("-c:a", "aac", "-b:a", "192k", "-af", "aformat=channel_layouts=5.1|stereo|mono");
  }

  // MPEG-TS muxer adds a 1.4s delay to all timestamps by default (muxdelay).
  // hls.js expects the stream to start at 0; the offset causes decode misalignment
  // after seeking (black screen) and bufferAppendError on some streams.
  args.push("-muxdelay", "0");

  // HLS output — short first segment for faster playback start
  if (fmp4) {
    args.push(
      "-f", "hls",
      "-hls_time", "6",
      "-hls_init_time", "1",
      "-hls_list_size", "0",
      "-hls_playlist_type", "event",
      "-hls_segment_type", "fmp4",
      "-hls_segment_filename", `${outputDir}/segment_%04d.m4s`,
      `${outputDir}/playlist.m3u8`,
    );
  } else {
    args.push(
      "-f", "hls",
      "-hls_time", "6",
      "-hls_init_time", "1",
      "-hls_list_size", "0",
      "-hls_playlist_type", "event",
      "-hls_segment_filename", `${outputDir}/segment_%04d.ts`,
      `${outputDir}/playlist.m3u8`,
    );
  }

  return args;
}
