import { NextRequest, NextResponse } from "next/server";
import fs from "fs/promises";
import path from "path";
import { requireUser } from "@/lib/auth-guard";
import { serveFile } from "@/lib/serve-file";
import { attachedFonts, discoverSubtitles, getSubtitlePath, subtitleStretch, toPublicTrack, type VideoContext } from ".";
import { fallbackFont } from "./fallback-font";

// The same answers for films and episodes; the routes only look the video up.

async function answer(context: () => VideoContext | null, respond: (c: VideoContext) => Promise<Response>): Promise<Response> {
  const guard = await requireUser();
  if (guard instanceof NextResponse) return guard;
  try {
    const c = context();
    return c ? await respond(c) : NextResponse.json({ error: "Not found" }, { status: 404 });
  } catch (error) {
    console.error("[subtitles]", error);
    return NextResponse.json({ error: "Subtitles failed" }, { status: 500 });
  }
}

const discover = (c: VideoContext) => discoverSubtitles(c.id, c.videoPath, c.discNumber, c.singleVideoFolder, c.domain);

export const subtitleList = (context: () => VideoContext | null) =>
  answer(context, async (c) => NextResponse.json((await discover(c)).map(toPublicTrack)));

/**
 * One track: WebVTT, or as it is with ?raw=1 (ASS script, PGS pictures).
 * ?from= &for= only that stretch of an embedded one, without reading the rest.
 * The track is looked up again by its id; no path ever comes from the client.
 */
export const subtitleTrack = (request: NextRequest, context: () => VideoContext | null, trackId: string) =>
  answer(context, async (c) => {
    const track = (await discover(c)).find((t) => t.id === trackId);
    if (!track) return NextResponse.json({ error: "Subtitle track not found" }, { status: 404 });
    const q = request.nextUrl.searchParams;
    const raw = q.get("raw") === "1";
    if (!track.supported || (track.kind === "pgs" && !raw)) return NextResponse.json({ error: "Image-based subtitles are not text" }, { status: 415 });
    const form = !raw || track.kind === "text" ? "vtt" : track.kind === "pgs" ? "sup" : "ass";
    const type = { vtt: "text/vtt; charset=utf-8", ass: "text/plain; charset=utf-8", sup: "application/octet-stream" }[form];
    if (q.has("from")) {
      const part = await subtitleStretch(c.videoPath, track, form, Math.max(0, Number(q.get("from")) || 0), Math.min(600, Number(q.get("for")) || 120)).catch(() => null);
      return part ? new Response(new Uint8Array(part), { headers: { "Content-Type": type, "Cache-Control": "private, max-age=3600" } }) : new Response(null, { status: 204 });
    }
    const body = await fs.readFile(await getSubtitlePath(c.id, c.discNumber, c.videoPath, track, form));
    return new Response(new Uint8Array(body), { headers: { "Content-Type": type, "Content-Length": String(body.length), "Cache-Control": "private, max-age=3600" } });
  });

/** Fonts for styled subtitles. ?font= one of them, else the list: names of attached ones, and what to use for all others. */
export const subtitleFonts = (request: NextRequest, context: () => VideoContext | null) =>
  answer(context, async (c) => {
    const wanted = request.nextUrl.searchParams.get("font");
    const keep = { "Content-Type": "font/collection", "Cache-Control": "private, max-age=31536000" };
    const fallback = fallbackFont();
    if (wanted === "fallback") return fallback ? serveFile(request, fallback.file, keep) : new Response(null, { status: 404 });
    const fonts = await attachedFonts(c.id, c.videoPath);
    if (wanted === null) return NextResponse.json({ attached: fonts.map((f) => path.basename(f)), fallback: fallback?.family ?? null });
    const file = fonts.find((f) => path.basename(f) === wanted);
    return file ? serveFile(request, file, keep) : new Response(null, { status: 404 });
  });
