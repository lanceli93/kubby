import { execFile } from "child_process";
import fs from "fs/promises";
import path from "path";
import { getFfmpegPath, getPreviewCacheDir, isPathInside } from "@/lib/paths";
import { toSdr } from "@/lib/transcode/video-filters";
import type { VideoFile } from "./source";
import { previewStep } from "./types";

// The picture over the timeline: the key frame nearest to a moment, made when
// somebody first points at it. Decoding one key frame takes about as long as
// opening the file, so nothing has to be prepared for a whole library.

const WIDTH = 320;
const AT_ONCE = 2;

interface Job {
  run: () => Promise<void>;
  drop: () => void;
}

const KEY = "__kubby_previews__";
interface State {
  running: number;
  waiting: Job[];
  making: Map<string, Promise<Buffer | null>>;
}
const state = () => ((globalThis as Record<string, unknown>)[KEY] ??= { running: 0, waiting: [], making: new Map() }) as State;

function next() {
  const s = state();
  while (s.running < AT_ONCE && s.waiting.length) {
    const job = s.waiting.pop()!; // where the pointer is now, not where it was
    s.running++;
    void job.run().finally(() => {
      s.running--;
      next();
    });
  }
  while (s.waiting.length > 8) s.waiting.shift()!.drop();
}

function grab(file: VideoFile, at: number): Promise<Buffer | null> {
  const filters = [`scale=${WIDTH}:-2:flags=fast_bilinear`, ...(file.video.hdr ? toSdr(file.video.hdr, "yuv420p") : [])];
  const args = ["-v", "error", "-nostdin", "-skip_frame", "nokey", "-noaccurate_seek", "-ss", String(at), "-i", file.path, "-map", "0:v:0", "-frames:v", "1", "-vf", filters.join(","), "-q:v", "5", "-f", "image2", "-c:v", "mjpeg", "-pix_fmt", "yuvj420p", "pipe:1"];
  return new Promise((resolve) => {
    execFile(getFfmpegPath(), args, { timeout: 15_000, killSignal: "SIGKILL", windowsHide: true, encoding: "buffer", maxBuffer: 4 * 1024 * 1024 }, (error, out) => resolve(error || !out.length ? null : out));
  });
}

const folder = (id: string) => path.join(getPreviewCacheDir(), id);

export async function preview(file: VideoFile, seconds: number): Promise<Buffer | null> {
  const dir = folder(file.id);
  if (!isPathInside(dir, getPreviewCacheDir())) return null;
  const step = previewStep(file.duration);
  const at = Math.max(0, Math.round(seconds / step) * step);
  const stat = await fs.stat(file.path);
  const cached = path.join(dir, `${file.disc}-${Math.floor(stat.mtimeMs).toString(36)}-${stat.size.toString(36)}-${at}.jpg`);
  try {
    return await fs.readFile(cached);
  } catch {
    // not made yet
  }
  const s = state();
  let making = s.making.get(cached);
  if (!making) {
    making = new Promise<Buffer | null>((resolve) => {
      s.waiting.push({
        drop: () => resolve(null),
        run: async () => {
          const picture = await grab(file, at);
          resolve(picture);
          if (!picture) return;
          await fs.mkdir(dir, { recursive: true }).catch(() => {});
          const tmp = `${cached}.${process.pid}`;
          await fs.writeFile(tmp, picture).then(() => fs.rename(tmp, cached)).catch(() => {});
        },
      });
      next();
    }).finally(() => s.making.delete(cached));
    s.making.set(cached, making);
  }
  return making;
}

export async function removePreviews(id: string): Promise<void> {
  const dir = folder(id);
  if (id && isPathInside(dir, getPreviewCacheDir())) await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
}
