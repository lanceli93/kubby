import { spawn } from "child_process";
import type { Readable } from "stream";
import { getFfmpegPath } from "@/lib/paths";
import { getLibx264Config, getResolutionBitrate, pickEncoder, type EncoderConfig } from "@/lib/transcode/hw-accel";
import { videoPath } from "@/lib/transcode/video-filters";
import type { VideoFile } from "./source";
import { PIPE_OFFSET, type PipeOptions } from "./types";

/**
 * A film as one endless fragmented MP4, from any point, for Media Source
 * Extensions. Nothing is written to disk and there is no session: the
 * connection is the session. A player with a full buffer stops reading, ffmpeg
 * blocks on the pipe, and a jump closes the connection and opens another.
 *
 * Times in the stream are times of the film plus PIPE_OFFSET (a decoding time
 * before zero cannot be written), wherever it starts.
 */
// 5.1 → 2.0 with the voices in front; ffmpeg's own mix leaves them quiet
const TO_STEREO = "aformat=channel_layouts=5.1,pan=stereo|FL=0.6*FL+0.75*FC+0.4*BL+0.2*LFE|FR=0.6*FR+0.75*FC+0.4*BR+0.2*LFE,alimiter=level=0:limit=0.97";

export function pipeArgs(file: VideoFile, o: PipeOptions, encoder: EncoderConfig): string[] {
  const copy = o.video === "copy";
  const path = copy ? null : videoPath({ encoder, codec: file.video.codec, width: file.video.width, maxWidth: o.maxWidth, hdr: file.video.hdr, chroma: file.video.chroma });
  const args = ["-hide_banner", "-loglevel", "error", "-nostdin", "-fflags", "+genpts+discardcorrupt"];
  if (path) args.push(...path.input);
  // Copied video can only start at a key frame; the sound starts there too, so both are there from the first picture
  if (copy) args.push("-noaccurate_seek");
  // With B-frames in a Matroska file ffmpeg aims 3/23 s early, which from a key frame is a whole group back
  if (o.start > 0) args.push("-ss", (o.start + (copy ? 0.14 : 0)).toFixed(3));
  args.push("-i", file.path, "-map", "0:v:0");
  if (o.audio !== null) args.push("-map", o.audio >= 0 ? `0:${o.audio}` : "0:a:0?");
  args.push("-sn", "-dn", "-map_metadata", "-1", "-map_chapters", "-1");

  if (copy) {
    args.push("-c:v", "copy", "-copypriorss", "1");
    if (/^(hevc|h265)$/.test(file.video.codec)) args.push("-tag:v", "hvc1"); // Safari takes no other
  } else {
    const rate = getResolutionBitrate(path!.width);
    args.push("-vf", path!.filters, "-c:v", encoder.name, ...encoder.qualityArgs, "-maxrate", rate.maxrate, "-bufsize", rate.bufsize, ...path!.color);
    // counted from the last one: times here do not start at zero
    args.push("-force_key_frames", "expr:if(isnan(prev_forced_t),1,gte(t,prev_forced_t+2))");
  }

  const track = file.audio.find((a) => a.index === o.audio) ?? file.audio[0];
  if (o.audio !== null) {
    if (o.audioCopy) args.push("-c:a", "copy");
    else if ((track?.channels ?? 2) > 2 && o.channels >= 6) args.push("-c:a", "aac", "-af", "aformat=channel_layouts=5.1", "-b:a", "448k");
    else args.push("-c:a", "aac", "-b:a", "224k", ...((track?.channels ?? 2) > 2 ? ["-af", TO_STEREO] : ["-ac", "2"]));
  }

  args.push(
    "-copyts", "-start_at_zero", "-output_ts_offset", String(PIPE_OFFSET), "-avoid_negative_ts", "disabled",
    "-max_muxing_queue_size", "4096", "-strict", "-2",
    // short fragments: the first picture does not wait for a whole group of frames
    "-movflags", "+empty_moov+default_base_moof+frag_keyframe+delay_moov+frag_discont", "-use_editlist", "0", "-frag_duration", "500000",
    "-f", "mp4", "pipe:1",
  );
  return args;
}

/** Resolves once there is data, so an error can still be told as a status. */
function start(args: string[], signal: AbortSignal): Promise<{ body: ReadableStream<Uint8Array> } | { error: string }> {
  return new Promise((resolve) => {
    const child = spawn(getFfmpegPath(), args, { stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
    const kill = () => void child.kill("SIGKILL");
    let tail = "";
    child.stderr.on("data", (d: Buffer) => (tail = (tail + d).slice(-1500)));
    child.on("error", (e) => resolve({ error: e.message }));
    child.on("close", (code) => {
      signal.removeEventListener("abort", kill);
      if (code && !signal.aborted) console.warn(`[pipe] ffmpeg ended with ${code}: ${tail.trim()}`);
      resolve({ error: tail.trim() || `ffmpeg ended with ${code}` }); // no effect after the first data
    });
    if (signal.aborted) kill();
    signal.addEventListener("abort", kill, { once: true });
    child.stdout.once("readable", () => {
      if (child.stdout.readableLength > 0) resolve({ body: bodyOf(child.stdout, kill) }); // else it is the end, "close" follows
    });
  });
}

/** Reads on when asked. Readable.toWeb throws where nobody can catch it when a viewer leaves halfway. */
function bodyOf(out: Readable, stop: () => void): ReadableStream<Uint8Array> {
  let over = false;
  return new ReadableStream<Uint8Array>(
    {
      start(controller) {
        const end = (error?: Error) => {
          if (over) return;
          over = true;
          if (error) controller.error(error);
          else controller.close();
        };
        out.on("end", () => end());
        out.on("error", end);
        out.on("close", () => end());
      },
      async pull(controller) {
        while (!over) {
          const chunk: Buffer | null = out.read();
          if (chunk) return controller.enqueue(new Uint8Array(chunk.buffer, chunk.byteOffset, chunk.length));
          await new Promise<void>((next) => {
            const on = () => {
              for (const e of ["readable", "end", "close", "error"]) out.off(e, on);
              next();
            };
            for (const e of ["readable", "end", "close", "error"]) out.on(e, on);
          });
        }
      },
      cancel() {
        over = true;
        stop();
      },
    },
    { highWaterMark: 1 },
  );
}

export async function openPipe(file: VideoFile, o: PipeOptions, signal: AbortSignal): Promise<Response> {
  const encoder = await pickEncoder();
  if (!encoder) return Response.json({ error: "FFmpeg not available" }, { status: 501 });
  let result = await start(pipeArgs(file, o, encoder), signal);
  // a driver that lists the codec and then refuses this film
  if ("error" in result && o.video === "encode" && encoder.isHardware && !signal.aborted) {
    console.warn(`[pipe] ${encoder.name} failed, on to the processor: ${result.error}`);
    result = await start(pipeArgs(file, o, getLibx264Config()), signal);
  }
  if ("error" in result) return Response.json({ error: result.error }, { status: 500 });
  return new Response(result.body, { headers: { "Content-Type": "video/mp4", "Cache-Control": "no-store", "X-Accel-Buffering": "no" } });
}
