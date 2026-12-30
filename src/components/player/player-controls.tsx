import type { SubtitleTrack } from "@/hooks/use-subtitles";
import type { AudioTrack } from "@/lib/playback/types";

// What the parts of the player share.

export interface BookmarkData {
  id: string;
  timestampSeconds: number;
  discNumber?: number;
  iconType?: string;
  tags?: string[];
  note?: string;
  thumbnailPath?: string | null;
  viewState?: { lon: number; lat: number; fov: number } | null;
}

interface CustomIcon {
  id: string;
  label: string;
  imagePath: string;
  dotColor?: string;
}

export interface PlayerControlsProps {
  currentTime: number;
  duration: number;
  isPlaying: boolean;
  playbackMode: "direct" | "remux" | "transcode" | null;
  encoderName: string | null;
  sourceVideoWidth: number | null;
  selectedMaxWidth: number;
  playbackRate: number;
  volume: number;
  isMuted: boolean;
  isFullscreen: boolean;
  isIOS: boolean;
  autoHideControls: boolean;
  showControls: boolean;
  bookmarks: BookmarkData[] | undefined;
  currentDisc: number;
  subtleMarkers: boolean;
  customIcons: CustomIcon[];
  skipSeconds: number;
  is360Mode: boolean;
  vrLayout: "mono" | "ou" | "sbs";
  onVrLayoutChange: (layout: "mono" | "ou" | "sbs") => void;
  isLocked: boolean;
  onToggleLock: () => void;
  onResetView?: () => void;
  /** `rough`: somewhere there will do. */
  onSeek: (seconds: number, rough?: boolean) => void;
  onPrepareSeek: (seconds: number) => void;
  onSkip: (seconds: number) => void;
  onTogglePlay: () => void;
  onSpeedChange: (rate: number) => void;
  onVolumeChange: (v: number) => void;
  onToggleMute: () => void;
  onToggleFullscreen: () => void;
  onToggleAutoHide: () => void;
  onToggle360Mode: () => void;
  onQuickBookmark: () => void;
  onDetailedBookmark: () => void;
  onResolutionChange: (maxWidth: number) => void;
  onSkipSecondsChange: (seconds: number) => void;
  onRestoreView?: (viewState: { lon: number; lat: number; fov: number }) => void;
  showOsd: (msg: string) => void;
  // Subtitles — all optional; the button is hidden when no tracks are provided
  subtitleTracks?: SubtitleTrack[];
  selectedSubtitleId?: string;
  onSubtitleChange?: (id: string) => void;
  subtitleDelay?: number;
  onSubtitleDelayChange?: (delay: number) => void;
  audioTracks: AudioTrack[];
  audioTrack: AudioTrack | null;
  onAudioChange: (track: AudioTrack) => void;
  /** Loaded parts of the video, in seconds. */
  buffered: [number, number][];
  /** Address of a small picture of a moment; null = no pictures. */
  previewUrl: ((seconds: number) => string) | null;
  /** The server can convert, so there is a choice of sizes. */
  canConvert: boolean;
  onInfo: () => void;
  subtitleLoading?: boolean;
  subtitleError?: boolean;
}

export function formatTime(s: number) {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = Math.floor(s % 60);
  if (h > 0) return `${h}:${m.toString().padStart(2, "0")}:${sec.toString().padStart(2, "0")}`;
  return `${m}:${sec.toString().padStart(2, "0")}`;
}
