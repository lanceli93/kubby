import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { movies, movieDiscs } from "@/lib/db/schema";

export * from "./types";
export { discoverSubtitles, discoverExternalSubtitles, discoverEmbeddedSubtitles, parseSubtitleTokens } from "./discover";
export { getSubtitleVttPath, removeSubtitleCache, decodeSubtitleBytes } from "./convert";

export interface MovieVideoContext {
  movieId: string;
  discNumber: number;
  videoPath: string;
  /** Not multi-disc — any subtitle in the folder belongs to this video. */
  singleVideoFolder: boolean;
}

/**
 * Resolve the video file for ?disc=N exactly like /api/movies/[id]/stream
 * (unknown disc falls back to the main file). Null if the movie doesn't exist.
 */
export function resolveMovieVideo(movieId: string, discParam: string | null): MovieVideoContext | null {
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
    movieId,
    discNumber,
    videoPath,
    singleVideoFolder: (movie.discCount ?? 1) <= 1,
  };
}
