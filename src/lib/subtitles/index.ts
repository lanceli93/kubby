import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { movies, movieDiscs, tvEpisodes } from "@/lib/db/schema";

export * from "./types";
export { discoverSubtitles, discoverExternalSubtitles, discoverEmbeddedSubtitles, parseSubtitleTokens } from "./discover";
export { attachedFonts, getSubtitlePath, removeSubtitleCache, subtitleStretch, decodeSubtitleBytes } from "./convert";

export interface VideoContext {
  domain: "movies" | "tv/episodes";
  id: string;
  discNumber: number;
  videoPath: string;
  /** Not multi-disc — any subtitle in the folder belongs to this video. */
  singleVideoFolder: boolean;
}

/**
 * Resolve the video file for ?disc=N exactly like /api/movies/[id]/stream
 * (unknown disc falls back to the main file). Null if the movie doesn't exist.
 */
export function resolveMovieVideo(movieId: string, discParam: string | null): VideoContext | null {
  const movie = db.select().from(movies).where(eq(movies.id, movieId)).get();
  if (!movie) return null;

  const parsed = discParam ? parseInt(discParam, 10) : 1;
  let discNumber = Number.isFinite(parsed) && parsed >= 1 ? parsed : 1;
  let videoPath = movie.filePath;
  if (discNumber > 1) {
    const disc = db
      .select()
      .from(movieDiscs)
      .where(and(eq(movieDiscs.movieId, movieId), eq(movieDiscs.discNumber, discNumber)))
      .get();
    if (disc) videoPath = disc.filePath;
    else discNumber = 1; // serving the main file, so use its streams too
  }
  return {
    domain: "movies",
    id: movieId,
    discNumber,
    videoPath,
    singleVideoFolder: (movie.discCount ?? 1) <= 1,
  };
}

/** Episodes share a folder, so only names tell whose a subtitle is. */
export function resolveEpisodeVideo(id: string): VideoContext | null {
  const episode = db.select().from(tvEpisodes).where(eq(tvEpisodes.id, id)).get();
  return episode ? { domain: "tv/episodes", id, discNumber: 1, videoPath: episode.filePath, singleVideoFolder: false } : null;
}
