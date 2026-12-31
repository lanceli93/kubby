import fs from "fs/promises";
import path from "path";
import crypto from "crypto";
import { and, asc, eq, isNull, or } from "drizzle-orm";
import { db } from "@/lib/db";
import { mediaStreams, tvMediaStreams } from "@/lib/db/schema";
import { cjkTokenLanguages, languageDisplayName, lookupLanguage, normalizeProbeLanguage } from "./languages";
import type { ResolvedSubtitleTrack } from "./types";

const SUBTITLE_EXTS = new Set([".srt", ".ass", ".ssa", ".vtt"]);
const SUBTITLE_SUBDIRS = new Set(["subs", "subtitles", "sub", "subtitle"]);

// Embedded codecs ffmpeg can turn into WebVTT text. Everything else
// (hdmv_pgs_subtitle, dvd_subtitle, dvb_subtitle, xsub, ...) is bitmap.
const TEXT_CODECS = new Set(["subrip", "srt", "ass", "ssa", "webvtt", "mov_text", "text"]);

const FORCED_TOKENS = new Set(["forced", "foreign"]);
const DEFAULT_TOKENS = new Set(["default"]);
const SDH_TOKENS = new Set(["sdh", "cc", "hi"]);

const PGS = "hdmv_pgs_subtitle";
const kindOf = (codec: string) => (codec === "ass" || codec === "ssa" ? "ass" : codec === PGS ? "pgs" : "text");

interface ParsedName {
  languages: string[];
  isForced: boolean;
  isDefault: boolean;
  isSdh: boolean;
}

/** Parse the language / flag tokens of a subtitle file-name suffix. */
export function parseSubtitleTokens(suffix: string): ParsedName {
  const out: ParsedName = { languages: [], isForced: false, isDefault: false, isSdh: false };
  const addLang = (l: string | null) => {
    if (l && !out.languages.includes(l)) out.languages.push(l);
  };

  // Hyphens are kept in the first pass so "zh-cn" / "pt-br" resolve whole.
  const coarse = suffix.split(/[.\s_[\](){}]+/).filter(Boolean);
  for (const raw of coarse) {
    const tok = raw.toLowerCase();
    const whole = lookupLanguage(tok);
    if (whole) { addLang(whole); continue; }
    for (const part of tok.split(/[-&+,]+/).filter(Boolean)) {
      if (FORCED_TOKENS.has(part)) out.isForced = true;
      else if (DEFAULT_TOKENS.has(part)) out.isDefault = true;
      else if (SDH_TOKENS.has(part)) out.isSdh = true;
      else {
        const hit = lookupLanguage(part);
        if (hit) addLang(hit);
        else for (const l of cjkTokenLanguages(part)) addLang(l);
      }
    }
  }
  return out;
}

function buildLabel(parsed: ParsedName, fallback: string): string {
  let label = parsed.languages.length > 0
    ? parsed.languages.map(languageDisplayName).join(" / ")
    : fallback;
  if (parsed.isForced) label += " · Forced";
  if (parsed.isSdh) label += " · SDH";
  return label;
}

function externalId(relName: string): string {
  const hash = crypto.createHash("sha1").update(relName).digest("hex");
  return `ext-${hash.slice(0, 12)}`;
}

async function listSubtitleFiles(dir: string): Promise<string[]> {
  // Returns paths relative to `dir`, forward-slashed (stable across platforms).
  const out: string[] = [];
  let entries: import("fs").Dirent[];
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    if (e.isFile() && SUBTITLE_EXTS.has(path.extname(e.name).toLowerCase())) {
      out.push(e.name);
    } else if (e.isDirectory() && SUBTITLE_SUBDIRS.has(e.name.toLowerCase())) {
      try {
        const sub = await fs.readdir(path.join(dir, e.name), { withFileTypes: true });
        for (const s of sub) {
          if (s.isFile() && SUBTITLE_EXTS.has(path.extname(s.name).toLowerCase())) {
            out.push(`${e.name}/${s.name}`);
          }
        }
      } catch {
        // unreadable subfolder — skip
      }
    }
  }
  return out;
}

/** "s1e2": releases of subtitles seldom have the name of the video, but they do have this. */
function episodeTag(name: string): string | null {
  const m = /s(\d{1,2})[ ._-]?e(\d{1,3})(?!\d)/i.exec(name);
  return m && `s${Number(m[1])}e${Number(m[2])}`;
}

/**
 * Sidecar subtitle files for a video. A file matches when its basename starts
 * with the video's basename (case-insensitive); in a single-video folder any
 * subtitle file in the folder (or its Subs/ subfolder) is accepted.
 */
export async function discoverExternalSubtitles(
  videoPath: string,
  opts: { singleVideoFolder: boolean }
): Promise<ResolvedSubtitleTrack[]> {
  const dir = path.dirname(videoPath);
  const videoBase = path.basename(videoPath, path.extname(videoPath)).toLowerCase();
  const files = await listSubtitleFiles(dir);
  const episode = opts.singleVideoFolder ? null : episodeTag(videoBase);

  const tracks: (ResolvedSubtitleTrack & { tagged: boolean; relName: string })[] = [];
  for (const relName of files) {
    const fileName = relName.split("/").pop()!;
    const ext = path.extname(fileName);
    const base = fileName.slice(0, -ext.length);
    // "Film 2.srt" is not for "Film", nor E10 for E1
    const rest = base.toLowerCase().startsWith(videoBase) ? base.slice(videoBase.length) : null;
    const sameEpisode = !!episode && episodeTag(base) === episode;
    const matches = rest !== null && !/^[a-z0-9]/i.test(rest);
    if (!matches && !sameEpisode && !opts.singleVideoFolder) continue;

    // For a name-matched file only the part after the video name carries
    // tags; otherwise the whole name is all we have.
    const suffix = matches ? base.slice(videoBase.length) : base;
    const parsed = parseSubtitleTokens(suffix);
    tracks.push({
      id: externalId(relName),
      source: "external",
      label: buildLabel(parsed, fileName),
      language: parsed.languages[0] ?? null,
      format: ext.slice(1).toLowerCase(),
      isDefault: parsed.isDefault,
      isForced: parsed.isForced,
      kind: kindOf(ext.slice(1).toLowerCase()),
      supported: true,
      filePath: path.join(dir, ...relName.split("/")),
      tagged: parsed.languages.length > 0,
      relName,
    });
  }

  tracks.sort((a, b) => {
    if (a.tagged !== b.tagged) return a.tagged ? -1 : 1;
    return a.relName.localeCompare(b.relName);
  });
  return tracks.map((t) => {
    const { tagged, relName, ...rest } = t;
    void tagged; void relName;
    return rest as ResolvedSubtitleTrack;
  });
}

/** Subtitle streams the scanner recorded for an episode, or for one disc of a movie. */
export function discoverEmbeddedSubtitles(id: string, discNumber: number, domain: "movies" | "tv/episodes" = "movies"): ResolvedSubtitleTrack[] {
  const discCond = discNumber === 1
    ? or(eq(mediaStreams.discNumber, 1), isNull(mediaStreams.discNumber))
    : eq(mediaStreams.discNumber, discNumber);
  const rows = domain === "movies"
    ? db.select().from(mediaStreams).where(and(eq(mediaStreams.movieId, id), eq(mediaStreams.streamType, "subtitle"), discCond)).orderBy(asc(mediaStreams.streamIndex)).all()
    : db.select().from(tvMediaStreams).where(and(eq(tvMediaStreams.episodeId, id), eq(tvMediaStreams.streamType, "subtitle"))).orderBy(asc(tvMediaStreams.streamIndex)).all();

  return rows.map((r, i) => {
    const codec = (r.codec || "unknown").toLowerCase();
    const language = normalizeProbeLanguage(r.language, r.title);
    const langName = language ? languageDisplayName(language) : null;
    const title = r.title?.trim() || null;
    // A title that only restates the language ("简体", "English") adds nothing.
    const titleIsLang = !!title && (
      title.toLowerCase() === langName?.toLowerCase() ||
      lookupLanguage(title) === language ||
      (cjkTokenLanguages(title).length === 1 && cjkTokenLanguages(title)[0] === language)
    );
    let label: string;
    if (langName && title && !titleIsLang) label = `${langName} (${title})`;
    else label = langName || title || `Track ${i + 1}`;
    if (r.isForced && !/forced/i.test(label)) label += " · Forced";
    return {
      id: `emb-${r.streamIndex}`,
      source: "embedded" as const,
      label,
      language,
      format: codec === PGS ? "pgs" : codec,
      isDefault: !!r.isDefault,
      isForced: !!r.isForced,
      kind: kindOf(codec),
      supported: TEXT_CODECS.has(codec) || codec === PGS,
      streamIndex: r.streamIndex,
    };
  });
}

/** External tracks first, then embedded; duplicate labels get disambiguated. */
export async function discoverSubtitles(
  movieId: string,
  videoPath: string,
  discNumber: number,
  singleVideoFolder: boolean,
  domain: "movies" | "tv/episodes" = "movies"
): Promise<ResolvedSubtitleTrack[]> {
  const external = await discoverExternalSubtitles(videoPath, { singleVideoFolder });
  const embedded = discoverEmbeddedSubtitles(movieId, discNumber, domain);
  const all = [...external, ...embedded];

  const counts = new Map<string, number>();
  for (const t of all) counts.set(t.label, (counts.get(t.label) ?? 0) + 1);
  for (const t of all) {
    if ((counts.get(t.label) ?? 0) > 1) {
      t.label += t.source === "external" ? ` (${t.format.toUpperCase()})` : ` (#${t.streamIndex})`;
    }
  }
  // Still colliding (e.g. two .zh.srt in root + Subs/) — fall back to file name.
  const seen = new Set<string>();
  for (const t of all) {
    if (seen.has(t.label) && t.source === "external") t.label = `${t.label} · ${path.basename(t.filePath)}`;
    seen.add(t.label);
  }
  return all;
}
