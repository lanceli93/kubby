/** Shared by the server and the player in the browser. */

export interface AudioTrack {
  /** Stream index in the file; -1 = not recorded, the first one. */
  index: number;
  codec: string;
  profile: string | null;
  channels: number;
  language: string | null;
  title: string | null;
  isDefault: boolean;
}

/** GET /api/movies/<id>/playback and /api/tv/episodes/<id>/playback */
export interface PlaybackSource {
  container: string;
  duration: number;
  video: {
    codec: string;
    profile: string | null;
    level: number | null;
    bitDepth: number;
    chroma: string;
    hdr: string | null;
    width: number;
    height: number;
    frameRate: number | null;
  };
  audio: AudioTrack[];
  /** What a conversion would run on; null = no ffmpeg, only the file itself can be played. */
  encoder: { name: string; hardware: boolean } | null;
}

export interface PipeOptions {
  start: number;
  /** Stream index, -1 = the first one, null = no sound */
  audio: number | null;
  video: "copy" | "encode";
  /** The browser takes this audio codec as it is. */
  audioCopy: boolean;
  /** Speakers on the other side. */
  channels: number;
  /** 0 = as large as sensible */
  maxWidth: number;
}

/** Seconds added to every time in a pipe, see pipe.ts. */
export const PIPE_OFFSET = 10;

/** Seconds between two pictures: about as many as a timeline has room for. */
export const previewStep = (duration: number) => (duration > 5400 ? 10 : duration > 1200 ? 5 : 2);
