import path from "path";
import { and, asc, eq, isNull, or } from "drizzle-orm";
import { db } from "@/lib/db";
import { mediaStreams, movieDiscs, movies, tvEpisodes, tvMediaStreams } from "@/lib/db/schema";
import type { AudioTrack, PlaybackSource } from "./types";

/** What the server knows about a film or episode it is about to play. */
export interface VideoFile {
  domain: "movies" | "tv/episodes";
  id: string;
  disc: number;
  path: string;
  container: string;
  duration: number;
  video: PlaybackSource["video"];
  audio: AudioTrack[];
}

type StreamRow = typeof mediaStreams.$inferSelect | typeof tvMediaStreams.$inferSelect;
interface FileRow {
  filePath: string;
  container: string | null;
  videoCodec: string | null;
  audioCodec: string | null;
  videoWidth: number | null;
  videoHeight: number | null;
  runtimeSeconds: number | null;
}

function build(domain: VideoFile["domain"], id: string, disc: number, file: FileRow, streams: StreamRow[]): VideoFile {
  const v = streams.find((s) => s.streamType === "video");
  const audio = streams
    .filter((s) => s.streamType === "audio")
    .map((s) => ({
      index: s.streamIndex,
      codec: (s.codec ?? "").toLowerCase(),
      profile: s.profile,
      channels: s.channels ?? 2,
      language: s.language,
      title: s.title?.trim() || null,
      isDefault: !!s.isDefault,
    }));
  return {
    domain,
    id,
    disc,
    path: file.filePath,
    container: (file.container || path.extname(file.filePath).slice(1)).toLowerCase(),
    duration: file.runtimeSeconds ?? 0,
    video: {
      codec: (v?.codec ?? file.videoCodec ?? "").toLowerCase(),
      profile: v?.profile ?? null,
      level: v?.level ?? null,
      bitDepth: v?.bitDepth ?? (/1[02](le|be)?$/.test(v?.pixFmt ?? "") ? 10 : 8),
      chroma: /4(2[24]|4[04])/.exec(v?.pixFmt ?? "")?.[0] ?? "420",
      hdr: v?.hdrType ?? null,
      width: v?.width ?? file.videoWidth ?? 0,
      height: v?.height ?? file.videoHeight ?? 0,
      frameRate: Number(v?.frameRate) || null,
    },
    // scanned before streams were recorded: the one track the file is known to have
    audio: audio.length || !file.audioCodec ? audio : [{ index: -1, codec: file.audioCodec.toLowerCase(), profile: null, channels: 2, language: null, title: null, isDefault: true }],
  };
}

export function movieFile(id: string, discParam: string | null): VideoFile | null {
  const movie = db.select().from(movies).where(eq(movies.id, id)).get();
  if (!movie) return null;
  const disc = Math.max(1, parseInt(discParam ?? "", 10) || 1);
  // A film's own runtime is the sum of its discs
  const part = (movie.discCount ?? 1) > 1 ? db.select().from(movieDiscs).where(and(eq(movieDiscs.movieId, id), eq(movieDiscs.discNumber, disc))).get() : undefined;
  const ofDisc = disc === 1 ? or(eq(mediaStreams.discNumber, 1), isNull(mediaStreams.discNumber)) : eq(mediaStreams.discNumber, disc);
  const streams = db.select().from(mediaStreams).where(and(eq(mediaStreams.movieId, id), ofDisc)).orderBy(asc(mediaStreams.streamIndex)).all();
  return build("movies", id, disc, part ?? movie, streams);
}

export function episodeFile(id: string): VideoFile | null {
  const episode = db.select().from(tvEpisodes).where(eq(tvEpisodes.id, id)).get();
  if (!episode) return null;
  const streams = db.select().from(tvMediaStreams).where(eq(tvMediaStreams.episodeId, id)).orderBy(asc(tvMediaStreams.streamIndex)).all();
  return build("tv/episodes", id, 1, episode, streams);
}
