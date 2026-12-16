"use client";

import { useRef, useState, useCallback } from "react";
import {
  Play,
  Pause,
  Volume2,
  VolumeX,
  Maximize,
  Minimize,
  ChevronsLeft,
  ChevronsRight,
  Bookmark,
  BookmarkPlus,
  PanelTop,
  RotateCcw,
  Gauge,
  Lock,
  Timer,
  Captions,
  Minus,
  Plus,
} from "lucide-react";
import { BUILTIN_BOOKMARK_ICONS, getBuiltinIcon } from "@/lib/bookmark-icons";
import { resolveImageSrc } from "@/lib/image-utils";
import { useTranslations } from "next-intl";
import { formatSubtitleDelay, type SubtitleTrack } from "@/hooks/use-subtitles";

const SPEED_OPTIONS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];

const RESOLUTION_OPTIONS = [
  { maxWidth: 0, labelKey: "resOriginal" as const },
  { maxWidth: 3840, labelKey: "res4K" as const },
  { maxWidth: 2560, labelKey: "res2_5K" as const },
  { maxWidth: 1920, labelKey: "res1080p" as const },
  { maxWidth: 1280, labelKey: "res720p" as const },
  { maxWidth: 854, labelKey: "res480p" as const },
];

const VR_LAYOUT_OPTIONS = [
  { value: "mono" as const, labelKey: "vrLayoutMono" as const },
  { value: "ou" as const, labelKey: "vrLayoutOU" as const },
  { value: "sbs" as const, labelKey: "vrLayoutSBS" as const },
];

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
  disabledIconIds: Set<string>;
  skipSeconds: number;
  is360Mode: boolean;
  vrLayout: "mono" | "ou" | "sbs";
  onVrLayoutChange: (layout: "mono" | "ou" | "sbs") => void;
  isLocked: boolean;
  onToggleLock: () => void;
  onResetView?: () => void;
  onSeek: (seconds: number) => void;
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
  subtitleLoading?: boolean;
  subtitleError?: boolean;
}

function formatTime(s: number) {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = Math.floor(s % 60);
  if (h > 0) return `${h}:${m.toString().padStart(2, "0")}:${sec.toString().padStart(2, "0")}`;
  return `${m}:${sec.toString().padStart(2, "0")}`;
}

export { formatTime };

export function PlayerControls({
  currentTime,
  duration,
  isPlaying,
  playbackMode,
  encoderName,
  sourceVideoWidth,
  selectedMaxWidth,
  playbackRate,
  volume,
  isMuted,
  isFullscreen,
  isIOS,
  autoHideControls,
  showControls,
  bookmarks,
  currentDisc,
  subtleMarkers,
  customIcons,
  disabledIconIds,
  skipSeconds,
  onSeek,
  onSkip,
  onTogglePlay,
  onSpeedChange,
  onVolumeChange,
  onToggleMute,
  onToggleFullscreen,
  is360Mode,
  vrLayout,
  onVrLayoutChange,
  isLocked,
  onToggleLock,
  onResetView,
  onToggleAutoHide,
  onToggle360Mode,
  onQuickBookmark,
  onDetailedBookmark,
  onResolutionChange,
  onSkipSecondsChange,
  onRestoreView,
  showOsd,
  subtitleTracks,
  selectedSubtitleId = "off",
  onSubtitleChange,
  subtitleDelay = 0,
  onSubtitleDelayChange,
  subtitleLoading = false,
  subtitleError = false,
}: PlayerControlsProps) {
  const tPlayer = useTranslations("player");
  const volumeAreaRef = useRef<HTMLDivElement>(null);
  const seekBarRef = useRef<HTMLDivElement>(null);
  const [showSpeedMenu, setShowSpeedMenu] = useState(false);
  const [showResMenu, setShowResMenu] = useState(false);
  const [showSkipMenu, setShowSkipMenu] = useState(false);
  const [showVrLayoutMenu, setShowVrLayoutMenu] = useState(false);
  const [showSubtitleMenu, setShowSubtitleMenu] = useState(false);
  const [showEncoderInfo, setShowEncoderInfo] = useState(false);
  const [showVolumeSlider, setShowVolumeSlider] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [dragProgress, setDragProgress] = useState(0);
  const dragProgressRef = useRef(0);

  const progress = duration > 0 ? (currentTime / duration) * 100 : 0;
  const displayProgress = isDragging ? dragProgress : progress;
  const displayTime = isDragging ? (dragProgress / 100) * duration : currentTime;

  const calcProgress = useCallback((clientX: number) => {
    const bar = seekBarRef.current;
    if (!bar) return 0;
    const rect = bar.getBoundingClientRect();
    return Math.min(100, Math.max(0, ((clientX - rect.left) / rect.width) * 100));
  }, []);

  const handlePointerDown = useCallback((e: React.PointerEvent) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = calcProgress(e.clientX);
    setIsDragging(true);
    setDragProgress(p);
    dragProgressRef.current = p;
  }, [calcProgress]);

  const handlePointerMove = useCallback((e: React.PointerEvent) => {
    if (!isDragging) return;
    const p = calcProgress(e.clientX);
    setDragProgress(p);
    dragProgressRef.current = p;
  }, [isDragging, calcProgress]);

  const handlePointerUp = useCallback(() => {
    if (!isDragging) return;
    setIsDragging(false);
    onSeek((dragProgressRef.current / 100) * duration);
  }, [isDragging, duration, onSeek]);

  const hasSubtitles = !!subtitleTracks && subtitleTracks.length > 0 && !!onSubtitleChange;
  const subtitleOn = selectedSubtitleId !== "off";

  // Shared subtitle menu body — desktop popover and mobile centered sheet differ only in density
  const renderSubtitleMenu = (variant: "desktop" | "mobile") => {
    if (!subtitleTracks || !onSubtitleChange) return null;
    const isMobileMenu = variant === "mobile";
    const rowClass = (selected: boolean, disabled: boolean) =>
      isMobileMenu
        ? `flex w-full items-center justify-between gap-4 px-4 py-3 text-left text-sm ${
            disabled ? "text-white/30" : selected ? "text-primary" : "text-white/80"
          }`
        : `flex w-full items-center justify-between gap-4 whitespace-nowrap px-4 py-1.5 text-left text-sm ${
            disabled
              ? "cursor-not-allowed text-white/30"
              : selected
                ? "bg-white/10 text-white"
                : "text-white/70 hover:bg-white/5 hover:text-white"
          }`;
    const check = (selected: boolean) =>
      selected ? <span className={isMobileMenu ? "text-primary" : "text-white"}>&#10003;</span> : null;
    const stepDelay = (d: number) => onSubtitleDelayChange?.(Math.round((subtitleDelay + d) * 10) / 10);
    const delayBtn = "flex h-7 w-7 items-center justify-center rounded-full bg-white/10 text-white/80 hover:bg-white/15 hover:text-white active:scale-95 transition-all cursor-pointer";

    return (
      <>
        <div className={isMobileMenu ? "px-4 py-2 text-xs text-white/40 font-medium" : "px-4 pt-1.5 pb-1 text-xs text-white/40 font-medium"}>
          {tPlayer("subtitlesLabel")}
        </div>
        <button
          onClick={() => { onSubtitleChange("off"); setShowSubtitleMenu(false); }}
          className={rowClass(!subtitleOn, false)}
        >
          <span>{tPlayer("subtitlesOff")}</span>
          {check(!subtitleOn)}
        </button>
        {subtitleTracks.map((track) => {
          const selected = track.id === selectedSubtitleId;
          return (
            <button
              key={track.id}
              disabled={!track.supported}
              onClick={() => { onSubtitleChange(track.id); setShowSubtitleMenu(false); }}
              className={rowClass(selected, !track.supported)}
              title={track.supported ? undefined : tPlayer("subtitleUnsupported")}
            >
              <span className="flex min-w-0 flex-col">
                <span className="flex items-center gap-2">
                  <span className="truncate max-w-[16rem]">{track.label}</span>
                  <span className="shrink-0 rounded bg-white/10 px-1.5 text-[0.625rem] leading-4 text-white/50">
                    {track.source === "external" ? tPlayer("subtitleExternal") : tPlayer("subtitleEmbedded")}
                  </span>
                  <span className="shrink-0 text-[0.625rem] uppercase text-white/35">{track.format}</span>
                </span>
                {!track.supported && (
                  <span className="text-[0.6875rem] text-white/30">{tPlayer("subtitleUnsupported")}</span>
                )}
                {selected && subtitleLoading && (
                  <span className="text-[0.6875rem] text-white/40">{tPlayer("subtitleLoading")}</span>
                )}
                {selected && subtitleError && !subtitleLoading && (
                  <span className="text-[0.6875rem] text-red-400/80">{tPlayer("subtitleLoadFailed")}</span>
                )}
              </span>
              {check(selected)}
            </button>
          );
        })}
        {onSubtitleDelayChange && (
          <div className={`mt-1 flex items-center justify-between gap-3 border-t border-white/10 px-4 ${isMobileMenu ? "pt-3 pb-2" : "pt-2 pb-1.5"}`}>
            <span className="text-xs text-white/50">{tPlayer("subtitleDelay")}</span>
            <div className="flex items-center gap-2">
              <button onClick={() => stepDelay(-0.5)} className={delayBtn} aria-label="-0.5s" title="Z">
                <Minus className="h-3.5 w-3.5" />
              </button>
              <span className="min-w-[3.25rem] text-center text-sm tabular-nums text-white">
                {formatSubtitleDelay(subtitleDelay)}
              </span>
              <button onClick={() => stepDelay(0.5)} className={delayBtn} aria-label="+0.5s" title="X">
                <Plus className="h-3.5 w-3.5" />
              </button>
              <button
                onClick={() => onSubtitleDelayChange(0)}
                disabled={subtitleDelay === 0}
                className="ml-1 text-xs text-white/50 hover:text-white disabled:opacity-30 disabled:hover:text-white/50 cursor-pointer disabled:cursor-default"
              >
                {tPlayer("subtitleDelayReset")}
              </button>
            </div>
          </div>
        )}
      </>
    );
  };

  return (
    <>
      {/* Left side panel — lock button on all sizes, other buttons mobile-only */}
      <div
        className={`absolute left-4 md:left-6 top-1/2 -translate-y-1/2 z-10 flex flex-col gap-3 transition-opacity duration-300 ${
          showControls ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <button
          onClick={onToggleLock}
          className={`flex items-center justify-center h-11 w-11 rounded-full backdrop-blur-sm active:scale-95 transition-all cursor-pointer ${
            isLocked ? "bg-primary/30 text-primary" : "bg-black/30 text-white/80 hover:text-white active:bg-white/10"
          }`}
          aria-label={isLocked ? "Unlock controls" : "Lock controls"}
        >
          <Lock className="h-5 w-5" />
        </button>
        {!isLocked && (
          <div className="md:hidden flex flex-col gap-3">
            <button
              onClick={onQuickBookmark}
              className="flex items-center justify-center h-11 w-11 rounded-full bg-black/30 backdrop-blur-sm text-white/80 active:scale-95 active:bg-white/10 transition-all"
              aria-label="Quick bookmark"
            >
              <Bookmark className="h-5 w-5" />
            </button>
            <button
              onClick={onToggle360Mode}
              className={`flex items-center justify-center h-11 w-11 rounded-full backdrop-blur-sm text-[0.6875rem] font-semibold active:scale-95 transition-all ${
                is360Mode ? "bg-primary/30 text-primary" : "bg-black/30 text-white/80 active:bg-white/10"
              }`}
              aria-label={is360Mode ? tPlayer("mode360On") : tPlayer("mode360Off")}
            >
              {tPlayer("mode360")}
            </button>
          </div>
        )}
      </div>

      {/* Mobile: right side panel — hidden when locked */}
      {!isLocked && <div
        className={`md:hidden absolute right-3 top-1/2 -translate-y-1/2 z-10 flex flex-col gap-3 items-center transition-opacity duration-300 ${
          showControls ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        {is360Mode && onResetView && (
          <button
            onClick={onResetView}
            className="flex items-center justify-center h-11 w-11 rounded-full bg-black/30 backdrop-blur-sm text-white/80 active:scale-95 active:bg-white/10 transition-all"
            aria-label="Reset view"
          >
            <RotateCcw className="h-5 w-5" />
          </button>
        )}
        {is360Mode && (
          <button
            onClick={(e) => { e.stopPropagation(); setShowVrLayoutMenu((v) => !v); }}
            className={`flex items-center justify-center min-w-[2.75rem] h-11 px-2 rounded-full backdrop-blur-sm text-[0.6875rem] font-semibold active:scale-95 transition-all ${
              vrLayout !== "mono" ? "bg-primary/30 text-primary" : "bg-black/30 text-white/80 active:bg-white/10"
            }`}
            aria-label={tPlayer("vrLayoutLabel")}
          >
            {tPlayer(VR_LAYOUT_OPTIONS.find((o) => o.value === vrLayout)!.labelKey)}
          </button>
        )}
        {playbackMode === "transcode" && (
          <button
            onClick={(e) => { e.stopPropagation(); setShowResMenu((v) => !v); }}
            className="flex items-center justify-center min-w-[2.75rem] h-11 px-3 rounded-full bg-black/30 backdrop-blur-sm text-[0.6875rem] font-semibold text-white/80 active:scale-95 active:bg-white/10 transition-all"
            aria-label="Transcode resolution"
          >
            {tPlayer(RESOLUTION_OPTIONS.find((r) => r.maxWidth === selectedMaxWidth)?.labelKey ?? "resOriginal")}
          </button>
        )}
        {hasSubtitles && (
          <button
            onClick={(e) => { e.stopPropagation(); setShowSubtitleMenu((v) => !v); }}
            className={`flex items-center justify-center h-11 w-11 rounded-full backdrop-blur-sm active:scale-95 transition-all ${
              subtitleOn ? "bg-primary/30 text-primary" : "bg-black/30 text-white/80 active:bg-white/10"
            }`}
            aria-label={tPlayer("subtitlesLabel")}
          >
            <Captions className="h-5 w-5" />
          </button>
        )}
        <button
          onClick={(e) => { e.stopPropagation(); setShowSpeedMenu(!showSpeedMenu); }}
          className={`flex items-center justify-center h-11 w-11 rounded-full backdrop-blur-sm active:scale-95 transition-all ${
            playbackRate !== 1 ? "bg-primary/30 text-primary" : "bg-black/30 text-white/80 active:bg-white/10"
          }`}
          aria-label="Playback speed"
        >
          <Gauge className="h-5 w-5" />
        </button>
        <button
          onClick={(e) => { e.stopPropagation(); setShowSkipMenu((v) => !v); }}
          className={`flex items-center justify-center h-11 w-11 rounded-full backdrop-blur-sm active:scale-95 transition-all ${
            skipSeconds !== 10 ? "bg-primary/30 text-primary" : "bg-black/30 text-white/80 active:bg-white/10"
          }`}
          aria-label="Skip duration"
        >
          <Timer className="h-5 w-5" />
        </button>
      </div>}

      {/* Mobile: centered speed picker overlay */}
      {showSpeedMenu && (
        <div
          className="md:hidden fixed inset-0 z-50 flex items-center justify-center"
          onClick={() => setShowSpeedMenu(false)}
        >
          <div className="absolute inset-0 bg-black/50" />
          <div
            className="relative rounded-2xl bg-zinc-900/95 backdrop-blur-xl py-2 shadow-2xl border border-white/10 min-w-[12.5rem]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-2 text-xs text-white/40 font-medium">{tPlayer("speedLabel")}</div>
            {SPEED_OPTIONS.map((rate) => (
              <button
                key={rate}
                onClick={() => { onSpeedChange(rate); setShowSpeedMenu(false); }}
                className={`flex w-full items-center justify-between px-4 py-3 text-sm ${
                  rate === playbackRate ? "text-primary" : "text-white/80"
                }`}
              >
                <span>{rate}x{rate === 1 ? " (Normal)" : ""}</span>
                {rate === playbackRate && <span className="text-primary">&#10003;</span>}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Mobile: centered subtitle picker overlay */}
      {showSubtitleMenu && hasSubtitles && (
        <div
          className="md:hidden fixed inset-0 z-50 flex items-center justify-center"
          onClick={() => setShowSubtitleMenu(false)}
        >
          <div className="absolute inset-0 bg-black/50" />
          <div
            className="relative max-h-[80vh] max-w-[90vw] overflow-y-auto rounded-2xl bg-zinc-900/95 backdrop-blur-xl py-2 shadow-2xl border border-white/10 min-w-[16.25rem]"
            onClick={(e) => e.stopPropagation()}
          >
            {renderSubtitleMenu("mobile")}
          </div>
        </div>
      )}

      {/* Mobile: centered VR layout picker overlay */}
      {showVrLayoutMenu && (
        <div
          className="md:hidden fixed inset-0 z-50 flex items-center justify-center"
          onClick={() => setShowVrLayoutMenu(false)}
        >
          <div className="absolute inset-0 bg-black/50" />
          <div
            className="relative rounded-2xl bg-zinc-900/95 backdrop-blur-xl py-2 shadow-2xl border border-white/10 min-w-[12.5rem]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-2 text-xs text-white/40 font-medium">{tPlayer("vrLayoutLabel")}</div>
            {VR_LAYOUT_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                onClick={() => { onVrLayoutChange(opt.value); setShowVrLayoutMenu(false); }}
                className={`flex w-full items-center justify-between px-4 py-3 text-sm ${
                  opt.value === vrLayout ? "text-primary" : "text-white/80"
                }`}
              >
                <span>{tPlayer(opt.labelKey)}</span>
                {opt.value === vrLayout && <span className="text-primary">&#10003;</span>}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Mobile: centered skip duration picker overlay */}
      {showSkipMenu && (
        <div
          className="md:hidden fixed inset-0 z-50 flex items-center justify-center"
          onClick={() => setShowSkipMenu(false)}
        >
          <div className="absolute inset-0 bg-black/50" />
          <div
            className="relative rounded-2xl bg-zinc-900/95 backdrop-blur-xl py-4 px-6 shadow-2xl border border-white/10 min-w-[16.25rem]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="text-xs text-white/40 font-medium mb-4">{tPlayer("skipDurationLabel")}</div>
            <div className="flex items-center justify-center mb-3">
              <span className="text-3xl font-semibold text-white tabular-nums">
                {tPlayer("skipDurationUnit", { seconds: skipSeconds })}
              </span>
            </div>
            <input
              type="range"
              min={1}
              max={60}
              step={1}
              value={skipSeconds}
              onChange={(e) => onSkipSecondsChange(parseInt(e.target.value))}
              className="w-full h-1 cursor-pointer appearance-none rounded-full bg-white/30 accent-primary"
            />
            <div className="flex justify-between text-[0.625rem] text-white/30 mt-1 mb-3">
              <span>1s</span>
              <span>60s</span>
            </div>
            <div className="text-[0.6875rem] text-white/30 text-center">
              {tPlayer("skipDurationHint")}
            </div>
          </div>
        </div>
      )}

      {/* Mobile: centered resolution picker overlay */}
      {showResMenu && (() => {
        const filtered = RESOLUTION_OPTIONS.filter(
          (opt) => opt.maxWidth === 0 || !sourceVideoWidth || sourceVideoWidth > opt.maxWidth
        );
        return (
          <div
            className="md:hidden fixed inset-0 z-50 flex items-center justify-center"
            onClick={() => setShowResMenu(false)}
          >
            <div className="absolute inset-0 bg-black/50" />
            <div
              className="relative rounded-2xl bg-zinc-900/95 backdrop-blur-xl py-2 shadow-2xl border border-white/10 min-w-[12.5rem]"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-4 py-2 text-xs text-white/40 font-medium">{tPlayer("resolutionLabel")}</div>
              {filtered.map((opt) => (
                <button
                  key={opt.maxWidth}
                  onClick={() => {
                    setShowResMenu(false);
                    if (opt.maxWidth === selectedMaxWidth) return;
                    onResolutionChange(opt.maxWidth);
                    showOsd(tPlayer("switchingTo", { label: tPlayer(opt.labelKey) }));
                  }}
                  className={`flex w-full items-center justify-between px-4 py-3 text-sm ${
                    opt.maxWidth === selectedMaxWidth ? "text-primary" : "text-white/80"
                  }`}
                >
                  <span>{tPlayer(opt.labelKey)}</span>
                  {opt.maxWidth === selectedMaxWidth && <span className="text-primary">&#10003;</span>}
                </button>
              ))}
            </div>
          </div>
        );
      })()}

      {/* Bottom controls */}
      <div
        className={`absolute inset-x-0 bottom-0 flex flex-col gap-2 md:gap-3 bg-gradient-to-t from-black/80 to-transparent px-3 md:px-8 pb-4 md:pb-6 pt-4 transition-opacity duration-300 ${
          showControls ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
        onClick={(e) => e.stopPropagation()}
      >
      {/* Seek bar — expanded touch target with drag support */}
      <div
        ref={seekBarRef}
        className="group relative cursor-pointer select-none touch-none py-3 -my-3"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      >
        {/* Center time display while dragging */}
        {isDragging && (
          <div className="absolute left-1/2 -translate-x-1/2 bottom-full mb-20 pointer-events-none">
            <div className="rounded-2xl bg-black/60 backdrop-blur-xl border border-white/10 px-6 py-3 shadow-2xl">
              <span className="text-3xl md:text-4xl font-medium text-white tabular-nums tracking-tight">
                {formatTime(displayTime)}
              </span>
            </div>
          </div>
        )}
        <div className={`relative rounded-full bg-white/30 transition-[height] duration-150 ${isDragging ? "h-1.5" : "h-1"}`}>
          <div
            className="h-full rounded-full bg-primary"
            style={{ width: `${displayProgress}%` }}
          />
          {/* Glow ring (visible during drag) */}
          {isDragging && (
            <div
              className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 h-7 w-7 rounded-full bg-primary/30"
              style={{ left: `${displayProgress}%` }}
            />
          )}
          {/* Thumb dot */}
          <div
            className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 rounded-full bg-primary ${isDragging ? "h-4 w-4 opacity-100 shadow-[0_0_8px_rgba(99,102,241,0.6)]" : "h-3 w-3 opacity-0 group-hover:opacity-100 transition-opacity duration-150"}`}
            style={{ left: `${displayProgress}%` }}
          />
          {/* Bookmark markers — hidden when locked */}
          {!isLocked && bookmarks?.filter((bm) => (bm.discNumber || 1) === currentDisc).map((bm) => {
          const builtin = getBuiltinIcon(bm.iconType || "bookmark");
          const customIcon = !builtin ? customIcons.find((c) => c.id === bm.iconType) : undefined;
          const naturalColor = builtin?.hexColor ?? customIcon?.dotColor ?? "#ffffff";
          const markerColor = subtleMarkers ? "#ffffff" : naturalColor;
          const MarkerIcon = builtin?.icon;
          return (
            <div
              key={bm.id}
              className={`group/marker absolute z-10 flex flex-col items-center cursor-pointer -translate-x-1/2 ${subtleMarkers ? "opacity-40 hover:opacity-80" : "opacity-50"}`}
              style={{
                left: `${duration > 0 ? (bm.timestampSeconds / duration) * 100 : 0}%`,
                bottom: "-2px",
              }}
              title={`${formatTime(bm.timestampSeconds)}${bm.note ? " - " + bm.note : ""}`}
              onClick={(e) => {
                e.stopPropagation();
                onSeek(bm.timestampSeconds);
                if (bm.viewState && onRestoreView) onRestoreView(bm.viewState);
              }}
            >
              <div className="mb-1 drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)]">
                {MarkerIcon ? (
                  <MarkerIcon className="h-5 w-5" style={{ color: markerColor }} />
                ) : customIcon ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img src={resolveImageSrc(customIcon.imagePath)} alt="" className={`h-5 w-5 object-contain ${subtleMarkers ? "brightness-200 grayscale" : ""}`} />
                ) : (() => {
                  const FallbackIcon = BUILTIN_BOOKMARK_ICONS[0].icon;
                  return <FallbackIcon className="h-5 w-5" style={{ color: markerColor }} />;
                })()}
              </div>
              <div
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: markerColor }}
              />
            </div>
          );
        })}
        </div>
      </div>

      {/* Mobile: time + play/pause row */}
      <div className="flex md:hidden items-center">
        {!isLocked && (
          <span className="tabular-nums text-xs text-white/80 whitespace-nowrap min-w-24">
            {formatTime(displayTime)} / {formatTime(duration)}
          </span>
        )}
        <div className="flex-1 flex items-center justify-center">
          <button onClick={onTogglePlay} className="text-white hover:text-white/90 active:scale-95 transition-transform">
            {isPlaying ? <Pause className="h-6 w-6" /> : <Play className="h-6 w-6" />}
          </button>
        </div>
        {!isLocked && <div className="min-w-24" />}
      </div>

      {/* Desktop bottom row */}
      <div className="relative hidden md:flex items-center justify-between">
        {/* Time display + encoder badge */}
        <div className="flex items-center gap-2">
          <span className="tabular-nums text-xs md:text-sm text-white/80">
            {formatTime(displayTime)} / {formatTime(duration)}
          </span>
          {!isLocked && playbackMode && (
            <div className="relative">
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setShowEncoderInfo((v) => !v);
                }}
                className="text-xs rounded px-1.5 py-0.5 text-white/60 hover:text-white transition-colors cursor-pointer"
              >
                {playbackMode === "direct" ? tPlayer("modeDirect")
                  : playbackMode === "remux" ? tPlayer("modeRemux")
                  : encoderName && encoderName !== "libx264" ? tPlayer("modeHW") : tPlayer("modeSW")}
              </button>
              {showEncoderInfo && (
                <div
                  className="absolute bottom-full left-0 mb-2 z-20 rounded-lg bg-zinc-900/95 px-3 py-2 shadow-xl backdrop-blur whitespace-nowrap"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="text-xs text-white/50 mb-0.5">
                    {playbackMode === "transcode" ? tPlayer("labelEncoder") : tPlayer("labelPlayback")}
                  </div>
                  <div className="text-sm text-white">
                    {playbackMode === "direct" ? tPlayer("descDirect")
                      : playbackMode === "remux" ? tPlayer("descRemux")
                      : encoderName === "h264_videotoolbox" ? "VideoToolbox (Apple GPU)"
                      : encoderName === "h264_nvenc" ? "NVENC (NVIDIA GPU)"
                      : "Software (CPU)"}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Center controls — desktop only (mobile has its own row above) */}
        <div className="absolute left-1/2 -translate-x-1/2 hidden md:flex items-center gap-4">
          <button
            onClick={() => { onSkip(-skipSeconds); showOsd(`\u2212${skipSeconds}s`); }}
            className="text-white/80 hover:text-white"
            title={`Rewind ${skipSeconds}s`}
          >
            <ChevronsLeft className="h-5 w-5" />
          </button>
          <button onClick={onTogglePlay} className="text-white hover:text-white/90">
            {isPlaying ? <Pause className="h-7 w-7" /> : <Play className="h-7 w-7" />}
          </button>
          <button
            onClick={() => { onSkip(skipSeconds); showOsd(`+${skipSeconds}s`); }}
            className="text-white/80 hover:text-white"
            title={`Forward ${skipSeconds}s`}
          >
            <ChevronsRight className="h-5 w-5" />
          </button>
        </div>

        {/* Right controls — invisible when locked (keep layout to prevent seek bar shift) */}
        <div className={`flex items-center gap-2 md:gap-4 transition-opacity duration-200 ${isLocked ? "opacity-0 pointer-events-none" : ""}`}>
          {/* Group: Bookmarks */}
          <div className="flex items-center gap-1 md:gap-1.5">
            <button
              onClick={onQuickBookmark}
              className="flex items-center justify-center h-6 w-6 md:h-auto md:w-auto text-white/60 hover:text-indigo-400 transition-colors"
              title="Quick bookmark (B)"
            >
              <Bookmark className="h-4 w-4 md:h-5 md:w-5" />
            </button>
            <button
              onClick={onDetailedBookmark}
              className="hidden md:flex items-center justify-center text-white/60 hover:text-yellow-400 transition-colors cursor-pointer"
              title="Detailed bookmark (Shift+B)"
            >
              <BookmarkPlus className="h-5 w-5" />
            </button>
          </div>

          <div className="w-px h-4 bg-white/20 hidden md:block" />

          {/* Group: Mode */}
          <div className="flex items-center gap-1 md:gap-1.5">
            <button
              onClick={onToggle360Mode}
              className={`text-[0.6875rem] md:text-xs font-semibold px-1.5 md:px-2 py-0.5 rounded leading-5 transition-colors cursor-pointer ${
                is360Mode
                  ? "bg-primary/25 text-primary"
                  : "bg-white/10 text-white/60 hover:bg-white/15 hover:text-white"
              }`}
              title={is360Mode ? tPlayer("mode360On") : tPlayer("mode360Off")}
            >
              {tPlayer("mode360")}
            </button>
            {is360Mode && (
              <div className="relative flex items-center">
                <button
                  onClick={(e) => { e.stopPropagation(); setShowVrLayoutMenu((v) => !v); }}
                  className={`text-[0.6875rem] md:text-xs font-semibold px-1.5 md:px-2 py-0.5 rounded leading-5 transition-colors cursor-pointer ${
                    vrLayout !== "mono"
                      ? "bg-primary/25 text-primary"
                      : "bg-white/10 text-white/60 hover:bg-white/15 hover:text-white"
                  }`}
                  title={tPlayer("vrLayoutLabel")}
                >
                  {tPlayer(VR_LAYOUT_OPTIONS.find((o) => o.value === vrLayout)!.labelKey)}
                </button>
                {showVrLayoutMenu && (
                  <div
                    className="absolute bottom-full right-0 mb-2 z-20 rounded-lg bg-zinc-900/95 py-1 shadow-xl backdrop-blur"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {VR_LAYOUT_OPTIONS.map((opt) => (
                      <button
                        key={opt.value}
                        onClick={() => {
                          setShowVrLayoutMenu(false);
                          onVrLayoutChange(opt.value);
                        }}
                        className={`block w-full whitespace-nowrap px-4 py-1.5 text-left text-sm ${
                          opt.value === vrLayout
                            ? "bg-white/10 text-white"
                            : "text-white/70 hover:bg-white/5 hover:text-white"
                        }`}
                      >
                        {tPlayer(opt.labelKey)}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
            {is360Mode && onResetView && (
              <button
                onClick={onResetView}
                className="flex items-center justify-center h-6 w-6 md:h-auto md:w-auto text-white/60 hover:text-white transition-colors cursor-pointer"
                title="Reset view (R)"
              >
                <RotateCcw className="h-4 w-4 md:h-5 md:w-5" />
              </button>
            )}
          </div>

          <div className="w-px h-4 bg-white/20" />

          {/* Group: Playback settings */}
          <div className="flex items-center gap-1 md:gap-1.5">
            {/* Subtitle selector (hidden when the item has no subtitle tracks) */}
            {hasSubtitles && (
              <div className="relative flex items-center">
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    setShowSubtitleMenu((v) => !v);
                  }}
                  className={`flex items-center justify-center transition-colors cursor-pointer ${
                    subtitleOn ? "text-primary" : "text-white/60 hover:text-white"
                  }`}
                  title={`${tPlayer("subtitlesLabel")} (C)`}
                >
                  <Captions className="h-5 w-5" />
                </button>
                {showSubtitleMenu && (
                  <div
                    className="absolute bottom-full right-0 mb-2 z-20 max-h-[60vh] min-w-[15rem] overflow-y-auto rounded-lg bg-zinc-900/95 py-1 shadow-xl backdrop-blur"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {renderSubtitleMenu("desktop")}
                  </div>
                )}
              </div>
            )}
            {/* Resolution selector (transcode only) */}
            {playbackMode === "transcode" && (() => {
              const filtered = RESOLUTION_OPTIONS.filter(
                (opt) => opt.maxWidth === 0 || !sourceVideoWidth || sourceVideoWidth > opt.maxWidth
              );
              return (
                <div className="relative flex items-center">
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setShowResMenu((v) => !v);
                    }}
                    className="text-[0.6875rem] md:text-xs font-semibold px-1.5 md:px-2 py-0.5 rounded leading-5 bg-white/10 text-white/60 hover:bg-white/15 hover:text-white transition-colors cursor-pointer"
                    title="Transcode resolution"
                  >
                    {tPlayer(RESOLUTION_OPTIONS.find((r) => r.maxWidth === selectedMaxWidth)?.labelKey ?? "resOriginal")}
                  </button>
                  {showResMenu && (
                    <div
                      className="absolute bottom-full right-0 mb-2 z-20 rounded-lg bg-zinc-900/95 py-1 shadow-xl backdrop-blur"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {filtered.map((opt) => (
                        <button
                          key={opt.maxWidth}
                          onClick={() => {
                            setShowResMenu(false);
                            if (opt.maxWidth === selectedMaxWidth) return;
                            onResolutionChange(opt.maxWidth);
                            showOsd(tPlayer("switchingTo", { label: tPlayer(opt.labelKey) }));
                          }}
                          className={`block w-full whitespace-nowrap px-4 py-1.5 text-left text-sm ${
                            opt.maxWidth === selectedMaxWidth
                              ? "bg-white/10 text-white"
                              : "text-white/70 hover:bg-white/5 hover:text-white"
                          }`}
                        >
                          {tPlayer(opt.labelKey)}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })()}

            {/* Speed control */}
            <div className="relative flex items-center">
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setShowSpeedMenu(!showSpeedMenu);
                }}
                className={`flex items-center justify-center transition-colors cursor-pointer ${
                  playbackRate !== 1
                    ? "text-primary"
                    : "text-white/60 hover:text-white"
                }`}
                title="Playback speed"
              >
                <Gauge className="h-5 w-5" />
              </button>
              {showSpeedMenu && (
                <div
                  className="absolute bottom-full right-0 mb-2 z-20 rounded-lg bg-zinc-900/95 py-1 shadow-xl backdrop-blur"
                  onClick={(e) => e.stopPropagation()}
                >
                  {SPEED_OPTIONS.map((rate) => (
                    <button
                      key={rate}
                      onClick={() => {
                        onSpeedChange(rate);
                        setShowSpeedMenu(false);
                      }}
                      className={`block w-full whitespace-nowrap px-4 py-1.5 text-left text-sm ${
                        rate === playbackRate
                          ? "bg-white/10 text-white"
                          : "text-white/70 hover:bg-white/5 hover:text-white"
                      }`}
                    >
                      {rate}x{rate === 1 ? " (Normal)" : ""}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="w-px h-4 bg-white/20 hidden md:block" />

          {/* Group: System */}
          <div className="flex items-center gap-1 md:gap-1.5">
            <button
              onClick={onToggleAutoHide}
              className={`hidden md:flex items-center justify-center transition-colors cursor-pointer ${
                autoHideControls ? "text-white/60 hover:text-white" : "text-indigo-400 hover:text-indigo-300"
              }`}
              title={autoHideControls ? "Auto-hide: on" : "Auto-hide: off (controls always visible)"}
            >
              <PanelTop className="h-5 w-5" />
            </button>
            {/* Volume control */}
            <div
              ref={volumeAreaRef}
              className="relative hidden md:flex items-center"
              onMouseEnter={() => setShowVolumeSlider(true)}
              onMouseLeave={() => setShowVolumeSlider(false)}
            >
              <button
                onClick={onToggleMute}
                className="text-white/60 hover:text-white"
                title={isMuted ? "Unmute (M)" : "Mute (M)"}
              >
                {isMuted || volume === 0 ? (
                  <VolumeX className="h-5 w-5" />
                ) : (
                  <Volume2 className="h-5 w-5" />
                )}
              </button>
              {showVolumeSlider && (
                <div
                  className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 rounded-lg bg-zinc-900/95 px-2 py-3 shadow-xl backdrop-blur"
                  onClick={(e) => e.stopPropagation()}
                >
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={isMuted ? 0 : volume}
                    onChange={(e) => onVolumeChange(parseFloat(e.target.value))}
                    className="h-24 w-1 cursor-pointer appearance-none rounded-full bg-white/30 accent-primary"
                    style={{ writingMode: "vertical-lr", direction: "rtl" } as React.CSSProperties}
                  />
                </div>
              )}
            </div>

            {/* Fullscreen (not supported on iOS WebKit) */}
            {!isIOS && (
              <button
                onClick={onToggleFullscreen}
                className="flex items-center justify-center h-6 w-6 md:h-auto md:w-auto text-white/60 hover:text-white"
                title="Fullscreen (F)"
              >
                {isFullscreen ? (
                  <Minimize className="h-4 w-4 md:h-5 md:w-5" />
                ) : (
                  <Maximize className="h-4 w-4 md:h-5 md:w-5" />
                )}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
    </>
  );
}
