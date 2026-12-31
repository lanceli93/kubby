"use client";

import { useHasMusicLibrary } from "@/hooks/use-has-music-library";
import { MusicPlayer } from "@/liquid/music/player";

/**
 * Shows the music player only when a music library exists. The
 * MusicPlayerProvider (and its persistent <audio>) is mounted separately and
 * unconditionally so playback survives navigation — this gate only controls
 * the visible part for non-music users.
 */
export function NowPlayingBarGate() {
  return useHasMusicLibrary() ? <MusicPlayer /> : null;
}
