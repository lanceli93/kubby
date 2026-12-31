import fs from "fs";
import { open } from "fs/promises";
import path from "path";

const MIME: Record<string, string> = {
  ".mp4": "video/mp4",
  ".m4v": "video/mp4",
  ".mov": "video/quicktime",
  ".mkv": "video/x-matroska",
  ".webm": "video/webm",
  ".avi": "video/x-msvideo",
  ".wmv": "video/x-ms-wmv",
  ".flv": "video/x-flv",
  ".ts": "video/mp2t",
};

export const mimeOf = (file: string) => MIME[path.extname(file).toLowerCase()] ?? "video/mp4";

const CHUNK = 512 * 1024;

/**
 * Reads only when the client asks for more. A film is never held in memory:
 * pushing a file read stream into a ReadableStream without looking at its
 * queue reads the whole file ahead of a player that has paused.
 */
function pull(file: string, start: number, end: number): ReadableStream<Uint8Array> {
  let handle: fs.promises.FileHandle | null = null;
  let at = start;
  const close = async () => {
    const h = handle;
    handle = null;
    await h?.close().catch(() => {});
  };
  return new ReadableStream<Uint8Array>(
    {
      async pull(controller) {
        try {
          handle ??= await open(file, "r");
          const size = Math.min(CHUNK, end - at + 1);
          const { bytesRead, buffer } = await handle.read(new Uint8Array(size), 0, size, at);
          at += bytesRead;
          if (bytesRead > 0) controller.enqueue(buffer.subarray(0, bytesRead));
          if (bytesRead === 0 || at > end) {
            await close();
            controller.close();
          }
        } catch (error) {
          await close();
          controller.error(error);
        }
      },
      cancel: close,
    },
    { highWaterMark: 1 },
  );
}

/** `bytes=a-b`, `bytes=a-` and `bytes=-n`; null = not a range we answer, "bad" = outside the file. */
export function parseRange(header: string | null, size: number): { start: number; end: number } | null | "bad" {
  const m = header && /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!m || (!m[1] && !m[2])) return null;
  const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
  const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  return start > end || start >= size ? "bad" : { start, end };
}

/** A media file with HTTP range support. */
export function serveFile(request: Request, file: string, headers: Record<string, string> = {}): Response {
  let stat: fs.Stats;
  try {
    stat = fs.statSync(file);
  } catch {
    return Response.json({ error: "File not found" }, { status: 404 });
  }
  const size = stat.size;
  const base = { "Content-Type": mimeOf(file), "Accept-Ranges": "bytes", "Last-Modified": stat.mtime.toUTCString(), ...headers };
  const range = parseRange(request.headers.get("range"), size);
  if (range === "bad") return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
  const { start, end } = range ?? { start: 0, end: size - 1 };
  return new Response(size === 0 ? null : pull(file, start, end), {
    status: range ? 206 : 200,
    headers: {
      ...base,
      "Content-Length": String(size === 0 ? 0 : end - start + 1),
      ...(range ? { "Content-Range": `bytes ${start}-${end}/${size}` } : {}),
    },
  });
}
