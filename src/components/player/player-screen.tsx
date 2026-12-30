"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useQuery, useMutation, useQueryClient, type QueryKey } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { fetchOk } from "@/components/shared/use-error-toast";
import { useRef, useEffect, useCallback, useState, useMemo } from "react";
import dynamic from "next/dynamic";
import { useUserPreferences, type UserPreferences } from "@/hooks/use-user-preferences";
import { usePlaybackSession } from "@/hooks/use-playback-session";
import { useIsIOS } from "@/hooks/use-is-ios";
import { useProgressSave } from "@/hooks/use-progress-save";
import { useSubtitles, formatSubtitleDelay } from "@/hooks/use-subtitles";
import "./liquid-player.css";
import type { BookmarkData } from "./player-controls";
import { audioName, LiquidPlayerControls } from "./liquid-controls";
import {
  LiquidBookmarkPanel,
  LiquidCenterPlay,
  LiquidHelp,
  LiquidInfo,
  LiquidOsd,
  LiquidWait,
  LiquidPlayerTopBar,
  type BookmarkDraft,
} from "./liquid-overlays";
import { previewStep } from "@/lib/playback/types";
import { SubtitleOverlay } from "./subtitle-overlay";

// The web player for films and episodes. The page around it knows what is
// played and what comes after it; everything on screen is here.

const Panorama360Player = dynamic(
  () => import("./panorama-360-player").then((m) => m.Panorama360Player),
  { ssr: false },
);

const DrawnSubtitles = dynamic(() => import("./drawn-subtitles").then((m) => m.DrawnSubtitles), { ssr: false });

export type VrLayout = "mono" | "ou" | "sbs";

export interface PlayerScreenProps {
  id: string;
  /** `/api/movies/<id>` or `/api/tv/episodes/<id>` */
  api: string;
  bookmarksKey: QueryKey;
  /** Its data has arrived: the video can be loaded. */
  ready: boolean;
  title: string;
  startAt: number;
  /** As saved with the film or episode. */
  vrLayout?: VrLayout | null;
  /** Films on more than one disc. */
  disc?: { current: number; total: number };
  /** Buttons and keys for the episodes around this one; null where there is none, undefined for films. */
  previous?: (() => void) | null;
  next?: (() => void) | null;
  /** The end of the video, or close enough; `save` stores the position. */
  onEnded: (save: (at: { seconds: number; disc?: number }) => Promise<void>, rewind: () => void) => void;
  /** The position was stored on the way out. */
  onLeft?: () => void;
}

const SPEED_OPTIONS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
const LOUDEST = 2;
const SETTINGS_KEY = "kubby-player";

/** Kept in this browser: how loud is a matter of the room. */
function readSettings(): { volume?: number; muted?: boolean; skip?: number } {
  try {
    return JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? "{}");
  } catch {
    return {};
  }
}

export function PlayerScreen({ id, api, bookmarksKey, ready, title, startAt, vrLayout: savedLayout, disc, previous, next, onEnded, onLeft }: PlayerScreenProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const tMovies = useTranslations("movies");
  const tPlayer = useTranslations("player");
  const currentDisc = disc?.current ?? 1;
  const isMultiDisc = (disc?.total ?? 1) > 1;

  const containerRef = useRef<HTMLDivElement>(null);
  const controlsTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const osdTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const doubleTapTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const lastWheel = useRef(0);
  const lastTapRef = useRef<{ time: number; x: number } | null>(null);

  const layoutOf = useRef("");
  const [showControls, setShowControls] = useState(true);
  // An open menu or a drag on the timeline keeps the controls up
  const [controlsPinned, setControlsPinned] = useState(false);
  const [autoHideControls, setAutoHideControls] = useState(true);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [osdMessage, setOsdMessage] = useState<string | null>(null);
  const [showHelp, setShowHelp] = useState(false);
  const [showBookmarkPanel, setShowBookmarkPanel] = useState(false);
  const [isLocked, setIsLocked] = useState(false);
  const [skipSeconds, setSkipSeconds] = useState(10);
  const isMobile = typeof navigator !== "undefined" && /iPad|iPhone|iPod|Android/i.test(navigator.userAgent);
  const [selectedMaxWidth, setSelectedMaxWidth] = useState(0);
  const [showInfo, setShowInfo] = useState(false);
  const boost = useRef<{ context: AudioContext; gain: GainNode } | null>(null);

  const { data: bookmarks } = useQuery<BookmarkData[]>({
    queryKey: bookmarksKey,
    queryFn: async () => {
      const r = await fetch(`${api}/bookmarks`);
      if (!r.ok) throw new Error("Failed to fetch bookmarks");
      return r.json();
    },
  });

  const { data: customIcons = [] } = useQuery<{ id: string; label: string; imagePath: string; dotColor?: string }[]>({
    queryKey: ["bookmark-icons"],
    queryFn: async () => {
      const r = await fetch("/api/settings/bookmark-icons");
      if (!r.ok) throw new Error("Failed to fetch bookmark icons");
      return r.json();
    },
  });

  const { data: userPrefs } = useUserPreferences();
  const disabledIconIds = useMemo(() => new Set(userPrefs?.disabledBookmarkIcons ?? []), [userPrefs?.disabledBookmarkIcons]);
  const subtleMarkers = userPrefs?.subtleBookmarkMarkers ?? false;
  const [is360Mode, setIs360Mode] = useState(false);
  const [vrLayout, setVrLayout] = useState<VrLayout>("mono");
  const resetViewRef = useRef<(() => void) | null>(null);
  const capture360Ref = useRef<(() => Promise<Blob | null>) | null>(null);
  const view360Ref = useRef<{ getView: () => { lon: number; lat: number; fov: number }; setView: (v: { lon: number; lat: number; fov: number }) => void } | null>(null);
  // Parse vs= param once on mount: "lon,lat,fov" → viewState, "off" → force non-360, absent → null
  const vsParamRef = useRef<{ mode: "360"; view: { lon: number; lat: number; fov: number } } | { mode: "flat" } | null>(undefined as unknown as null);
  if (vsParamRef.current === (undefined as unknown as null)) {
    const vsParam = searchParams.get("vs");
    if (vsParam === "off") {
      vsParamRef.current = { mode: "flat" };
    } else if (vsParam) {
      const parts = vsParam.split(",").map(Number);
      vsParamRef.current = parts.length === 3 && parts.every((n) => !isNaN(n))
        ? { mode: "360", view: { lon: parts[0], lat: parts[1], fov: parts[2] } }
        : null;
    } else {
      vsParamRef.current = null;
    }
  }
  // Out of the address, so a refresh uses the preference
  useEffect(() => {
    const url = new URL(window.location.href);
    if (!url.searchParams.has("vs")) return;
    url.searchParams.delete("vs");
    window.history.replaceState(window.history.state, "", url.toString());
  }, []);
  const initialViewState = vsParamRef.current?.mode === "360" ? vsParamRef.current.view : null;

  // Sync 360 mode from user preferences
  useEffect(() => {
    if (userPrefs) setIs360Mode(userPrefs.player360Mode);
  }, [userPrefs]);

  // On bookmark navigation, override 360 mode and persist
  const bookmarkOverrideApplied = useRef(false);
  useEffect(() => {
    if (!userPrefs || bookmarkOverrideApplied.current || !vsParamRef.current) return;
    bookmarkOverrideApplied.current = true;
    const target = vsParamRef.current.mode === "360";
    setIs360Mode(target);
    if (target !== userPrefs.player360Mode) {
      queryClient.setQueryData<UserPreferences>(["userPreferences"], (old) =>
        old ? { ...old, player360Mode: target } : old
      );
      fetch("/api/settings/personal-metadata", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ player360Mode: target }),
      }).catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userPrefs]);

  const isIOS = useIsIOS();

  const showOsd = useCallback((msg: string) => {
    setOsdMessage(msg);
    clearTimeout(osdTimer.current);
    osdTimer.current = setTimeout(() => setOsdMessage(null), 800);
  }, []);

  const session = usePlaybackSession({
    basePath: api,
    disc: isMultiDisc ? currentDisc : null,
    maxWidth: selectedMaxWidth,
    startAt,
    ready,
    showOsd,
    failedText: tPlayer("cannotPlay"),
  });

  // Progress save hook
  const saveProgress = useProgressSave({
    movieId: id,
    basePath: api,
    currentDisc,
    isPlaying: session.isPlaying,
    getRealTime: session.getRealTime,
  });

  // Subtitles — rendered by our own overlay timed by getRealTime() (HLS sessions
  // restart at the seek point, so native <track> timing would be wrong)
  const subtitles = useSubtitles({
    basePath: api,
    currentDisc,
    getRealTime: session.getRealTime,
    seekingRef: session.seekingRef,
    enabled: ready && session.playbackMode !== null,
    canDraw: !!session.source && !is360Mode,
    currentTime: session.currentTime,
  });

  function cycleSubtitle() {
    const ids = subtitles.tracks.filter((t) => t.supported).map((t) => t.id);
    if (ids.length === 0) return;
    const order = ["off", ...ids];
    const next = order[(order.indexOf(subtitles.selectedId) + 1) % order.length];
    subtitles.select(next);
    showOsd(next === "off" ? tPlayer("subtitlesOffOsd") : subtitles.tracks.find((t) => t.id === next)?.label ?? next);
  }

  function adjustSubtitleDelay(step: number) {
    if (subtitles.selectedId === "off") return;
    const next = Math.round((subtitles.delay + step) * 10) / 10;
    subtitles.setDelay(next);
    showOsd(tPlayer("subtitleDelayOsd", { value: formatSubtitleDelay(next) }));
  }

  // The layout saved with this film or episode
  useEffect(() => {
    if (!ready || layoutOf.current === id) return;
    layoutOf.current = id;
    setVrLayout(savedLayout ?? "mono");
  }, [ready, id, savedLayout]);

  // Persist VR layout choice per film or episode
  const changeVrLayout = useCallback((layout: VrLayout) => {
    setVrLayout(layout);
    fetch(`${api}/user-data`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ vrLayout: layout }),
    }).catch(() => {});
  }, [api]);

  // Controls visibility
  const resetControlsTimer = useCallback(() => {
    setShowControls(true);
    clearTimeout(controlsTimer.current);
    if (!autoHideControls) return;
    controlsTimer.current = setTimeout(() => {
      if (session.isPlaying) {
        setShowControls(false);
      }
    }, 3000);
  }, [session.isPlaying, autoHideControls]);

  useEffect(() => {
    if (!autoHideControls) {
      clearTimeout(controlsTimer.current);
      setShowControls(true);
    } else if (session.isPlaying) {
      resetControlsTimer();
    } else {
      clearTimeout(controlsTimer.current);
      setShowControls(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.isPlaying, autoHideControls]);

  // Speed helpers
  function changeSpeed(rate: number) {
    if (!session.videoRef.current) return;
    session.videoRef.current.playbackRate = rate;
    setPlaybackRate(rate);
    showOsd(`${rate}×`);
  }

  function cycleSpeed(direction: 1 | -1) {
    const idx = SPEED_OPTIONS.indexOf(playbackRate);
    const next = idx + direction;
    if (next >= 0 && next < SPEED_OPTIONS.length) {
      changeSpeed(SPEED_OPTIONS[next]);
    }
  }

  // Volume: up to 100% is the element's, above that an amplifier
  const applyVolume = useCallback((v: number, muted: boolean) => {
    const video = session.videoRef.current;
    if (!video) return;
    video.volume = Math.min(1, v);
    video.muted = muted;
    if (v > 1 && !boost.current) {
      // once it exists the sound of the element goes through it for good
      const context = new AudioContext();
      const gain = context.createGain();
      context.createMediaElementSource(video).connect(gain).connect(context.destination);
      boost.current = { context, gain };
    }
    if (boost.current) {
      boost.current.gain.gain.value = Math.max(1, v);
      void boost.current.context.resume();
    }
  }, [session.videoRef]);

  useEffect(() => {
    const kept = readSettings();
    const v = Math.min(1, kept.volume ?? 1); // louder than loud is not a surprise to start with
    // eslint-disable-next-line react-hooks/set-state-in-effect -- storage of the browser, not there on the server
    setVolume(v);
    setIsMuted(!!kept.muted);
    if (kept.skip) setSkipSeconds(kept.skip);
    applyVolume(v, !!kept.muted);
    return () => void boost.current?.context.close();
  }, [applyVolume]);

  const keep = (changed: ReturnType<typeof readSettings>) => {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify({ ...readSettings(), ...changed }));
    } catch {
      // not kept, then
    }
  };

  function changeVolume(v: number) {
    const next = Math.round(Math.max(0, Math.min(isIOS ? 1 : LOUDEST, v)) * 100) / 100;
    const muted = next > 0 ? false : isMuted;
    setVolume(next);
    setIsMuted(muted);
    applyVolume(next, muted);
    keep({ volume: next, muted });
    showOsd(tPlayer("volumeOsd", { value: Math.round(next * 100) }));
  }

  function toggleMute() {
    const muted = !isMuted;
    setIsMuted(muted);
    applyVolume(volume, muted);
    keep({ muted });
    showOsd(muted ? tPlayer("muted") : tPlayer("volumeOsd", { value: Math.round(volume * 100) }));
  }

  function cycleAudio() {
    const tracks = session.source?.audio ?? [];
    if (tracks.length < 2) return;
    const i = (tracks.findIndex((a) => a.index === session.audioTrack?.index) + 1) % tracks.length;
    session.changeAudio(tracks[i]);
    showOsd(tPlayer("audioOsd", { name: audioName(tracks[i], i, tPlayer) }));
  }

  // Fullscreen
  function toggleFullscreen() {
    if (!containerRef.current) return;
    if (document.fullscreenElement) {
      document.exitFullscreen();
    } else {
      containerRef.current.requestFullscreen();
    }
  }

  useEffect(() => {
    function onFsChange() {
      setIsFullscreen(!!document.fullscreenElement);
    }
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  // Capture video frame for bookmark thumbnails, returns blob + aspect ratio
  async function captureVideoFrame(): Promise<{ blob: Blob | null; aspect: number | null }> {
    let blob: Blob | null = null;
    if (is360Mode && capture360Ref.current) {
      blob = await capture360Ref.current();
    } else {
      const video = session.videoRef.current;
      if (!video || !video.videoWidth || !video.videoHeight) return { blob: null, aspect: null };
      const canvas = document.createElement("canvas");
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext("2d");
      if (!ctx) return { blob: null, aspect: null };
      ctx.drawImage(video, 0, 0);
      blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.92));
    }
    // Read actual image dimensions from the blob
    let aspect: number | null = null;
    if (blob) {
      try {
        const bmp = await createImageBitmap(blob);
        aspect = bmp.width / bmp.height;
        bmp.close();
      } catch { /* fallback: no aspect */ }
    }
    return { blob, aspect };
  }

  // Bookmark mutations
  const qbTemplate = userPrefs?.quickBookmarkTemplate;

  const postBookmark = async ({ iconType, tags, note }: BookmarkDraft) => {
    const { blob: thumbnail, aspect } = await captureVideoFrame();
    const formData = new FormData();
    formData.append("timestampSeconds", String(Math.floor(session.getRealTime())));
    if (disc) formData.append("discNumber", String(currentDisc));
    formData.append("iconType", iconType);
    if (tags.length > 0) formData.append("tags", JSON.stringify(tags));
    if (note) formData.append("note", note);
    if (thumbnail) formData.append("thumbnail", thumbnail, "thumb.jpg");
    if (aspect) formData.append("thumbnailAspect", String(aspect));
    if (is360Mode && view360Ref.current) formData.append("viewState", JSON.stringify(view360Ref.current.getView()));
    return fetchOk(`${api}/bookmarks`, { method: "POST", body: formData }).then((r) => r.json());
  };

  const addQuickBookmark = useMutation({
    mutationFn: () => postBookmark({ iconType: qbTemplate?.iconType || "bookmark", tags: qbTemplate?.tags ?? [], note: qbTemplate?.note ?? "" }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: bookmarksKey });
      showOsd(tMovies("bookmarkAdded"));
    },
    onError: () => showOsd(tMovies("bookmarkSaveFailed")),
  });

  const saveDetailedBookmark = useMutation({
    mutationFn: postBookmark,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: bookmarksKey });
      setShowBookmarkPanel(false);
      showOsd(tMovies("bookmarkSaved"));
    },
    onError: () => showOsd(tMovies("bookmarkSaveFailed")),
  });

  /** To another episode: what was watched of this one is kept. Going on during the credits counts as the end. */
  const go = (to: () => void) => {
    const video = session.videoRef.current;
    if (to === next && session.duration > 0 && session.getRealTime() / session.duration > 0.92) {
      video?.pause();
      onEnded(saveProgress.mutate, () => session.setCurrentTime(0));
      return;
    }
    if (video && !video.ended) void saveProgress.mutate({ seconds: session.getRealTime() }).then(onLeft);
    video?.pause();
    setShowBookmarkPanel(false);
    session.setCurrentTime(0);
    to();
  };

  // Keyboard shortcuts
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

      switch (e.key) {
        case " ":
        case "k":
          e.preventDefault();
          session.togglePlay();
          break;
        case "ArrowLeft":
          e.preventDefault();
          session.skip(e.shiftKey ? -30 : -5);
          showOsd(e.shiftKey ? "\u221230s" : "\u22125s");
          resetControlsTimer();
          break;
        case "ArrowRight":
          e.preventDefault();
          session.skip(e.shiftKey ? 30 : 5);
          showOsd(e.shiftKey ? "+30s" : "+5s");
          resetControlsTimer();
          break;
        case "ArrowUp":
          e.preventDefault();
          changeVolume(volume + 0.05);
          break;
        case "ArrowDown":
          e.preventDefault();
          changeVolume(volume - 0.05);
          break;
        case "f":
        case "Enter":
          e.preventDefault();
          if (!isIOS) toggleFullscreen();
          break;
        case "m":
          e.preventDefault();
          toggleMute();
          break;
        case ".":
        case ",":
          e.preventDefault();
          session.step(e.key === "." ? 1 : -1);
          break;
        case "a":
        case "A":
          if (e.ctrlKey || e.metaKey || e.altKey) break;
          e.preventDefault();
          cycleAudio();
          break;
        case "i":
        case "I":
          if (e.ctrlKey || e.metaKey || e.altKey) break;
          e.preventDefault();
          setShowInfo((v) => !v);
          break;
        case "0": case "1": case "2": case "3": case "4": case "5": case "6": case "7": case "8": case "9":
          if (e.ctrlKey || e.metaKey || e.altKey || !session.duration) break;
          e.preventDefault();
          session.seekTo((session.duration * Number(e.key)) / 10);
          resetControlsTimer();
          break;
        case ">":
          e.preventDefault();
          cycleSpeed(1);
          break;
        case "<":
          e.preventDefault();
          cycleSpeed(-1);
          break;
        case "b":
        case "B":
          e.preventDefault();
          if (e.shiftKey) {
            if (session.videoRef.current && !session.videoRef.current.paused) session.videoRef.current.pause();
            setShowBookmarkPanel(true);
          } else {
            addQuickBookmark.mutate();
          }
          break;
        case "r":
          if (is360Mode) {
            e.preventDefault();
            resetViewRef.current?.();
            showOsd(tPlayer("viewReset"));
          }
          break;
        case "c":
        case "C":
          if (e.ctrlKey || e.metaKey || e.altKey) break;
          e.preventDefault();
          cycleSubtitle();
          break;
        case "z":
        case "Z":
          if (e.ctrlKey || e.metaKey || e.altKey) break;
          e.preventDefault();
          adjustSubtitleDelay(-0.5);
          break;
        case "x":
        case "X":
          if (e.ctrlKey || e.metaKey || e.altKey) break;
          e.preventDefault();
          adjustSubtitleDelay(0.5);
          break;
        case "n":
        case "N":
        case "p":
        case "P": {
          if (e.ctrlKey || e.metaKey || e.altKey) break;
          const to = e.key.toLowerCase() === "n" ? next : previous;
          if (!to) break;
          e.preventDefault();
          go(to);
          break;
        }
        case "?":
          e.preventDefault();
          setShowHelp((v) => !v);
          break;
        case "Escape":
          if (showBookmarkPanel) {
            e.preventDefault();
            setShowBookmarkPanel(false);
          } else if (showHelp) {
            e.preventDefault();
            setShowHelp(false);
          }
          break;
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [volume, isMuted, playbackRate, session.isPlaying, session.duration, session.seekTo, session.source, session.audioTrack, session.changeAudio, showHelp, showBookmarkPanel, is360Mode, subtitles.tracks, subtitles.selectedId, subtitles.delay, previous, next]);

  const controlsShown = showControls || controlsPinned;
  const step = previewStep(session.duration);
  // rounded here too: the address is what the browser keeps a picture by
  const previewUrl = session.source?.encoder ? (seconds: number) => `${api}/preview?t=${Math.round(seconds / step) * step}${isMultiDisc ? `&disc=${currentDisc}` : ""}` : null;

  return (
    <div
      ref={containerRef}
      className="pl"
      data-idle={!controlsShown || undefined}
      onMouseMove={(e) => {
        // In 360° mode, suppress controls during drag (mouse button held)
        if (is360Mode && e.buttons > 0) return;
        resetControlsTimer();
      }}
      onWheel={(e) => {
        // the menus scroll, a 360° view zooms
        if (is360Mode || (e.target as Element).closest(".lg") || Math.abs(e.deltaY) < 4) return;
        const now = performance.now();
        if (now - lastWheel.current < 40) return; // a touchpad sends dozens
        lastWheel.current = now;
        changeVolume(volume + (e.deltaY < 0 ? 0.05 : -0.05));
      }}
      // its two clicks have started and stopped the video, so that is as it was
      onDoubleClick={(e) => {
        if (!isMobile && !(e.target as Element).closest(".lg, button")) toggleFullscreen();
      }}
      onTouchStart={is360Mode ? undefined : resetControlsTimer}
      onClick={(e) => {
        resetControlsTimer();
        if (!isMobile) {
          session.togglePlay();
          return;
        }
        // Mobile: double-tap left/right to skip, single tap to toggle play
        const now = Date.now();
        const lastTap = lastTapRef.current;
        const midX = window.innerWidth / 2;
        if (lastTap && now - lastTap.time < 300) {
          // Double tap
          clearTimeout(doubleTapTimer.current);
          lastTapRef.current = null;
          const lastSide = lastTap.x < midX ? "left" : "right";
          const thisSide = e.clientX < midX ? "left" : "right";
          if (lastSide === thisSide) {
            if (thisSide === "left") {
              session.skip(-skipSeconds);
              showOsd(`\u2212${skipSeconds}s`);
            } else {
              session.skip(skipSeconds);
              showOsd(`+${skipSeconds}s`);
            }
          } else {
            session.togglePlay();
          }
        } else {
          // First tap — wait for potential second tap
          lastTapRef.current = { time: now, x: e.clientX };
          doubleTapTimer.current = setTimeout(() => {
            lastTapRef.current = null;
            session.togglePlay();
          }, 300);
        }
      }}
    >
      <video
        ref={session.videoRef}
        className={is360Mode ? "absolute h-0 w-0 opacity-0" : "h-full w-full"}
        playsInline
        disableRemotePlayback
        onLoadedMetadata={(e) => {
          e.currentTarget.playbackRate = playbackRate; // a new source starts at 1×
        }}
        onEnded={() => onEnded(saveProgress.mutate, () => session.setCurrentTime(0))}
      />

      {/* Freeze-frame overlay: a canvas drawn with the last video frame,
          shown during HLS session swaps to cover the black flash.
          Hidden by default; the hook shows/hides it via direct DOM. */}
      <canvas
        ref={session.freezeCanvasRef}
        className="pointer-events-none absolute inset-0 h-full w-full object-contain"
        style={{ display: "none" }}
      />

      {is360Mode && (
        <Panorama360Player
          videoRef={session.videoRef}
          isPlaying={session.isPlaying}
          layout={vrLayout}
          onResetRef={(fn) => { resetViewRef.current = fn; }}
          onCaptureRef={(fn) => { capture360Ref.current = fn; }}
          onViewRef={(fns) => {
            view360Ref.current = fns;
            if (initialViewState) {
              fns.setView(initialViewState);
            }
          }}
        />
      )}

      {subtitles.drawn && <DrawnSubtitles subtitle={subtitles.drawn} video={session.videoRef} delay={subtitles.delay} fonts={`${api}/subtitle-fonts?disc=${currentDisc}`} onFail={subtitles.drawingFailed} />}
      <SubtitleOverlay lines={subtitles.activeLines} raised={controlsShown} />

      <LiquidPlayerTopBar
        title={title}
        disc={isMultiDisc ? tPlayer("discOf", { current: currentDisc, total: disc!.total }) : undefined}
        hidden={!controlsShown}
        locked={isLocked}
        onBack={() => {
          void saveProgress.mutate({ seconds: session.getRealTime(), disc: disc?.current }).then(onLeft);
          router.back();
        }}
        onHelp={() => setShowHelp((v) => !v)}
      />

      <LiquidWait show={session.waiting} />
      <LiquidCenterPlay show={!session.isPlaying && !session.waiting && !session.failed && !osdMessage && !isLocked && !showBookmarkPanel} />
      <LiquidOsd message={osdMessage} />
      <LiquidHelp show={showHelp} subtitles={subtitles.tracks.length > 0} sounds={(session.source?.audio.length ?? 0) > 1} episodes={next !== undefined} onClose={() => setShowHelp(false)} />

      {showInfo && <LiquidInfo video={session.videoRef} source={session.source} mode={session.playbackMode} encoder={session.encoderName} audio={session.audioTrack} />}

      <LiquidBookmarkPanel
        show={showBookmarkPanel}
        seconds={session.getRealTime}
        customIcons={customIcons}
        disabledIconIds={disabledIconIds}
        saving={saveDetailedBookmark.isPending}
        onSave={saveDetailedBookmark.mutate}
        onClose={() => setShowBookmarkPanel(false)}
      />

      <LiquidPlayerControls
        onPinChange={setControlsPinned}
        currentTime={session.currentTime}
        duration={session.duration}
        isPlaying={session.isPlaying}
        playbackMode={session.playbackMode}
        encoderName={session.encoderName}
        sourceVideoWidth={session.source?.video.width ?? null}
        selectedMaxWidth={selectedMaxWidth}
        playbackRate={playbackRate}
        volume={volume}
        isMuted={isMuted}
        isFullscreen={isFullscreen}
        isIOS={isIOS}
        autoHideControls={autoHideControls}
        showControls={controlsShown}
        bookmarks={bookmarks}
        currentDisc={currentDisc}
        subtleMarkers={subtleMarkers}
        customIcons={customIcons}
        skipSeconds={skipSeconds}
        onSeek={session.seekTo}
        onPrepareSeek={session.prepareSeek}
        onSkip={session.skip}
        onTogglePlay={session.togglePlay}
        onSpeedChange={changeSpeed}
        onVolumeChange={changeVolume}
        onToggleMute={toggleMute}
        onToggleFullscreen={toggleFullscreen}
        is360Mode={is360Mode}
        vrLayout={vrLayout}
        onVrLayoutChange={changeVrLayout}
        isLocked={isLocked}
        onToggleLock={() => setIsLocked((v) => !v)}
        onResetView={() => resetViewRef.current?.()}
        onToggleAutoHide={() => setAutoHideControls((v) => !v)}
        onToggle360Mode={() => {
          const next = !is360Mode;
          setIs360Mode(next);
          showOsd(next ? tPlayer("mode360On") : tPlayer("mode360Off"));
          queryClient.setQueryData<UserPreferences>(["userPreferences"], (old) =>
            old ? { ...old, player360Mode: next } : old
          );
          fetch("/api/settings/personal-metadata", {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ player360Mode: next }),
          }).catch(() => {});
        }}
        onPrevious={previous && (() => go(previous))}
        onNext={next && (() => go(next))}
        onQuickBookmark={() => addQuickBookmark.mutate()}
        onDetailedBookmark={() => {
          if (session.videoRef.current && !session.videoRef.current.paused) session.videoRef.current.pause();
          setShowBookmarkPanel(true);
        }}
        onResolutionChange={async (maxWidth) => {
          setSelectedMaxWidth(maxWidth);
          await session.changeResolution(maxWidth);
        }}
        onSkipSecondsChange={(seconds) => {
          setSkipSeconds(seconds);
          keep({ skip: seconds });
        }}
        audioTracks={session.source?.audio ?? []}
        audioTrack={session.audioTrack}
        onAudioChange={session.changeAudio}
        buffered={session.buffered}
        previewUrl={previewUrl}
        canConvert={!!session.source?.encoder || session.playbackMode === "transcode"}
        onInfo={() => setShowInfo(true)}
        onRestoreView={(vs) => view360Ref.current?.setView(vs)}
        showOsd={showOsd}
        subtitleTracks={subtitles.tracks}
        selectedSubtitleId={subtitles.selectedId}
        onSubtitleChange={subtitles.select}
        subtitleDelay={subtitles.delay}
        onSubtitleDelayChange={subtitles.setDelay}
        subtitleLoading={subtitles.isLoading}
        subtitleError={!!subtitles.error}
      />
    </div>
  );
}
