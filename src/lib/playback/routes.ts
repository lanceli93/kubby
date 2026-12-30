import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import { requireUser } from "@/lib/auth-guard";
import { pickEncoder } from "@/lib/transcode/hw-accel";
import { keyframeBefore } from "@/lib/transcode/keyframe-index";
import { openPipe } from "./pipe";
import { preview } from "./previews";
import type { VideoFile } from "./source";
import type { PlaybackSource } from "./types";

// The same three answers for films and episodes; the routes only look the file up.

type Find = (request: NextRequest) => VideoFile | null | Promise<VideoFile | null>;

async function guarded(request: NextRequest, find: Find): Promise<VideoFile | Response> {
  const guard = await requireUser();
  if (guard instanceof NextResponse) return guard;
  const file = await find(request);
  if (!file) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!fs.existsSync(file.path)) return NextResponse.json({ error: "File not found" }, { status: 404 });
  return file;
}

/** What is in the file; the browser decides how to play it, it knows best what it can. */
export async function sourceResponse(request: NextRequest, find: Find): Promise<Response> {
  const file = await guarded(request, find);
  if (file instanceof Response) return file;
  const encoder = await pickEncoder();
  const { container, duration, video, audio } = file;
  return NextResponse.json({ container, duration, video, audio, encoder: encoder && { name: encoder.name, hardware: encoder.isHardware } } satisfies PlaybackSource);
}

/** ?start= &audio=<stream|none> &v=copy|encode &a=copy|encode &ch= &w= */
export async function pipeResponse(request: NextRequest, find: Find): Promise<Response> {
  const file = await guarded(request, find);
  if (file instanceof Response) return file;
  const q = request.nextUrl.searchParams;
  const number = (key: string, or: number) => {
    const n = Number(q.get(key) ?? NaN);
    return Number.isFinite(n) && n >= 0 ? n : or;
  };
  const wanted = q.get("audio");
  const track = file.audio.find((a) => String(a.index) === wanted) ?? file.audio.find((a) => a.isDefault) ?? file.audio[0];
  return openPipe(
    file,
    {
      start: number("start", 0),
      audio: wanted === "none" || !track ? null : track.index,
      video: q.get("v") === "copy" ? "copy" : "encode",
      audioCopy: q.get("a") === "copy",
      channels: number("ch", 2),
      maxWidth: Math.floor(number("w", 0)),
    },
    request.signal,
  );
}

/** ?t= seconds: a small picture of about then; 204 when there is none or the pointer has moved on. */
export async function previewResponse(request: NextRequest, find: Find): Promise<Response> {
  const file = await guarded(request, find);
  if (file instanceof Response) return file;
  const picture = await preview(file, Number(request.nextUrl.searchParams.get("t")) || 0);
  if (!picture) return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
  return new Response(new Uint8Array(picture), { headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=86400" } });
}

/** ?t= seconds: where a quick jump to about there should land, null = nowhere better than there. */
export async function keyframeResponse(request: NextRequest, find: Find): Promise<Response> {
  const file = await guarded(request, find);
  if (file instanceof Response) return file;
  const t = Number(request.nextUrl.searchParams.get("t")) || 0;
  return NextResponse.json({ time: t > 0 ? await keyframeBefore(file.path, t) : null }, { headers: { "Cache-Control": "private, max-age=3600" } });
}
