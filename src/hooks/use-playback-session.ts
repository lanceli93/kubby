"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { AudioTrack, PlaybackSource } from "@/lib/playback/types";
import { choose, type Choice } from "@/lib/player/choose";
import { PipePlayer } from "@/lib/player/pipe-player";
import { useNativeHls } from "./use-native-hls";

export interface UsePlaybackSessionOptions {
  /** `/api/movies/<id>` or `/api/tv/episodes/<id>` */
  basePath: string;
  /** null for a film on one disc */
  disc: number | null;
  /** 0 = original; anything else is converted to at most this width. */
  maxWidth: number;
  startAt: number;
  ready: boolean;
  showOsd: (message: string) => void;
  /** Said when nothing plays the file. */
  failedText: string;
}

const LANGUAGE_KEY = "kubby-audio-language";
const trackKey = (basePath: string) => `kubby-audio:${basePath}`;
const stored = (key: string) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const store = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    // not kept, then
  }
};

/** What was chosen for this film, else the language chosen last, else what the file says. */
function firstTrack(source: PlaybackSource, basePath: string): AudioTrack | null {
  const id = stored(trackKey(basePath));
  const language = stored(LANGUAGE_KEY);
  return source.audio.find((a) => String(a.index) === id) ?? source.audio.find((a) => language && a.language === language) ?? source.audio.find((a) => a.isDefault) ?? source.audio[0] ?? null;
}

function speakers(): number {
  try {
    const context = new AudioContext();
    const n = context.destination.maxChannelCount;
    void context.close();
    return n;
  } catch {
    return 2;
  }
}

const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || typeof MediaSource === "undefined";

export function usePlaybackSession({ basePath, disc, maxWidth, startAt, ready, showOsd, failedText }: UsePlaybackSessionOptions) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const pipe = useRef<PipePlayer | null>(null);
  /** Key frames before the times the pointer has been at. */
  const keyframes = useRef(new Map<number, Promise<number | null>>());
  const avoid = useRef(new Set<Choice["mode"]>());
  const run = useRef(0);
  const jump = useRef(0);
  const channels = useRef(0);
  /** What to do when the source of the moment does not play. */
  const failure = useRef<(why: string) => void>(() => {});
  // After a jump that landed on the key frame before its target, the clock
  // stays at the target until the picture gets there: it must not run backwards.
  const hold = useRef<{ time: number; floor: number } | null>(null);
  /** Last known time of the film: the element forgets it when it gets another source. */
  const at = useRef(0);

  const [source, setSource] = useState<PlaybackSource | null>(null);
  const [mode, setMode] = useState<Choice["mode"] | null>(null);
  const [encoderName, setEncoderName] = useState<string | null>(null);
  const [audioTrack, setAudioTrack] = useState<AudioTrack | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [waiting, setWaiting] = useState(true);
  const [failed, setFailed] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [buffered, setBuffered] = useState<[number, number][]>([]);
  const hls = useNativeHls(videoRef, showOsd);

  const getRealTime = useCallback(() => (videoRef.current?.currentTime || 0) + hls.offset.current, [hls.offset]);

  // The last picture stays up while the element changes its source
  const freezeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const freeze = useCallback(() => {
    const video = videoRef.current, canvas = freezeCanvasRef.current;
    if (!video?.videoWidth || !canvas || video.readyState < 2) return;
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext("2d")?.drawImage(video, 0, 0);
    canvas.style.display = "block";
  }, []);
  const unfreeze = useCallback(() => {
    if (freezeCanvasRef.current) freezeCanvasRef.current.style.display = "none";
  }, []);

  const pipeUrl = useCallback(
    (choice: Choice, track: AudioTrack | null, width: number) => {
      const mobile = /Android/i.test(navigator.userAgent);
      const q = new URLSearchParams({ v: choice.mode === "remux" ? "copy" : "encode", audio: track ? String(track.index) : "none", a: choice.audioCopy ? "copy" : "encode", ch: String((channels.current ||= speakers())), w: String(width || (mobile ? 2560 : 0)) });
      if (disc !== null) q.set("disc", String(disc));
      return (start: number) => `${basePath}/pipe?${q}&start=${start.toFixed(3)}`;
    },
    [basePath, disc],
  );

  const fail = useCallback(() => {
    setFailed(true);
    setWaiting(false);
    unfreeze();
  }, [unfreeze]);

  /** Puts a source into the element. */
  const load = useCallback(
    function load(source: PlaybackSource, track: AudioTrack | null, width: number, time: number, play: boolean) {
      const video = videoRef.current;
      if (!video) return;
      const choice = choose(source, track, { smaller: width > 0 && width < source.video.width, avoid: avoid.current });
      if (avoid.current.has(choice.mode)) return fail();
      setMode(choice.mode);
      setEncoderName(choice.mode === "transcode" ? (source.encoder?.name ?? null) : null);
      const again = (from: Choice["mode"], why: string) => {
        console.warn(`[player] ${from} failed: ${why}`);
        avoid.current.add(from);
        pipe.current?.destroy(); // an element with an error takes nothing more from it
        pipe.current = null;
        load(source, track, width, at.current, play);
      };
      failure.current = (why) => again(choice.mode, why);

      const url = pipeUrl(choice, track, width);
      if (choice.mode !== "direct" && pipe.current) {
        void pipe.current.reload(url);
        return;
      }
      freeze();
      pipe.current?.destroy();
      pipe.current = null;
      if (choice.mode === "direct") {
        video.src = `${basePath}/stream${disc !== null ? `?disc=${disc}` : ""}`;
        if (time > 0) video.currentTime = time;
      } else {
        pipe.current = new PipePlayer(video, { url, duration: source.duration, onFail: (kind, why) => (kind === "media" ? again(choice.mode, why) : fail()) }, time);
        if (choice.mode === "remux" && source.video.width >= 3840) pipe.current.rough = time;
      }
      if (play) video.play().catch(() => setWaiting(false)); // not without a click: the page was opened by its address
    },
    [basePath, disc, pipeUrl, freeze, fail],
  );

  // A film, an episode or a disc to play
  useEffect(() => {
    const video = videoRef.current;
    if (!ready || !video) return;
    const mine = ++run.current;
    freeze();
    pipe.current?.destroy();
    pipe.current = null;
    avoid.current.clear();
    keyframes.current.clear();
    hold.current = null;
    at.current = startAt;
    setFailed(false);
    setWaiting(true);
    setMode(null);
    setBuffered([]);
    setCurrentTime(startAt);

    const begin = async () => {
      if (isIOS()) {
        const started = await hls.start(basePath, { disc, at: startAt, maxWidth: maxWidth || 2560 });
        if (mine !== run.current) return;
        setMode(started.mode);
        setEncoderName(started.encoder ?? null);
        if (started.durationSeconds) setDuration(started.durationSeconds);
        if (started.hlsUrl) await hls.show(started.hlsUrl);
        else video.src = started.directUrl!;
        if (!started.sessionId && startAt > 0) video.currentTime = startAt;
        video.play().catch(() => setWaiting(false));
        return;
      }
      const r = await fetch(`${basePath}/playback${disc !== null ? `?disc=${disc}` : ""}`);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const found: PlaybackSource = await r.json();
      if (mine !== run.current) return;
      const track = firstTrack(found, basePath);
      setSource(found);
      setAudioTrack(track);
      if (found.duration) setDuration(found.duration);
      load(found, track, maxWidth, startAt, true);
    };
    begin().catch((error) => {
      console.error("[player]", error);
      if (mine === run.current) fail();
    });
    return () => {
      run.current++;
    };
    // The size changes through changeResolution
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [basePath, disc, startAt, ready]);

  useEffect(
    () => () => {
      pipe.current?.destroy();
      pipe.current = null;
    },
    [],
  );

  // What the element is doing
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    let slow: ReturnType<typeof setTimeout> | undefined;
    const busy = () => {
      clearTimeout(slow);
      slow = setTimeout(() => setWaiting(true), 250); // most jumps are done by then
    };
    const done = () => {
      clearTimeout(slow);
      setWaiting(false);
    };
    const ranges = () => {
      const b = video.buffered;
      setBuffered(Array.from({ length: b.length }, (_, i) => [b.start(i) + hls.offset.current, b.end(i) + hls.offset.current]));
    };
    const on: Record<string, () => void> = {
      waiting: busy,
      seeking: busy,
      playing: done,
      canplay: done,
      seeked: () => {
        if (video.readyState >= 2) done();
      },
      loadeddata: unfreeze,
      progress: ranges,
      play: () => setIsPlaying(true),
      pause: () => setIsPlaying(false),
      loadedmetadata: () => {
        // a container Chrome knows with a picture it does not: only the sound would play
        if (!video.videoWidth && !isIOS()) return failure.current("no picture");
        if (!hls.session.current && Number.isFinite(video.duration)) setDuration(video.duration);
      },
      timeupdate: () => {
        if (hls.seeking.current || !video.currentTime) return;
        const now = getRealTime();
        const h = hold.current;
        if (h && now < h.time && now >= h.floor) return;
        hold.current = null;
        at.current = now;
        setCurrentTime(now);
      },
      error: () => {
        const e = video.error;
        if (!e || e.code === MediaError.MEDIA_ERR_ABORTED || !video.getAttribute("src")) return;
        if (isIOS()) fail();
        else failure.current(e.message || `code ${e.code}`);
      },
    };
    for (const [name, handler] of Object.entries(on)) video.addEventListener(name, handler);
    return () => {
      clearTimeout(slow);
      for (const [name, handler] of Object.entries(on)) video.removeEventListener(name, handler);
    };
  }, [getRealTime, unfreeze, fail, hls.offset, hls.seeking, hls.session]);

  useEffect(() => {
    if (failed) showOsd(failedText);
  }, [failed, failedText, showOsd]);

  const keyframeAt = useCallback(
    (seconds: number) => {
      const t = Math.floor(seconds);
      let found = keyframes.current.get(t);
      if (!found) {
        found = fetch(`${basePath}/keyframe?t=${t}${disc !== null ? `&disc=${disc}` : ""}`)
          .then((r) => (r.ok ? r.json() : null))
          .then((k) => k?.time ?? null)
          .catch(() => null);
        keyframes.current.set(t, found);
      }
      return found;
    },
    [basePath, disc],
  );
  const canLand = !!source?.encoder && mode !== null && mode !== "transcode"; // a conversion starts with a key frame anywhere

  /** The pointer is over this time and may be about to click. */
  const prepareSeek = useCallback((seconds: number) => void (canLand && keyframeAt(seconds)), [canLand, keyframeAt]);

  /**
   * `rough`: from the timeline, where a pixel is seconds wide. Lands on the key
   * frame before and shows it at once; the way from there is short to watch and
   * long to decode.
   */
  const seekTo = useCallback(
    (seconds: number, rough = false) => {
      const video = videoRef.current;
      if (!video) return;
      const target = Math.max(0, duration ? Math.min(seconds, duration - 0.2) : seconds);
      const before = at.current;
      hold.current = null;
      at.current = target;
      setCurrentTime(target);
      if (hls.session.current) return hls.seek(target);
      const land = (to: number) => {
        hold.current = to < target || pipe.current?.rough != null ? { time: target, floor: to - (pipe.current ? 20 : 0.5) } : null;
        video.currentTime = to;
      };
      const mine = ++jump.current;
      const lands = canLand && (rough || (source?.video.width ?? 0) >= 3840);
      if (pipe.current) pipe.current.rough = lands ? target : null;
      land(target);
      if (!lands) return;
      const loaded = pipe.current?.has(target);
      if (loaded === false) return; // a new pipe starts at the key frame and says so
      // Going there at once and correcting on the way loses nothing when the answer is late
      void keyframeAt(target).then((k) => {
        if (mine !== jump.current || !video.seeking || k === null || k > target || target - k < 0.2 || target - k > 20) return;
        if (loaded && !pipe.current?.has(k)) return;
        if (!rough && target > before && k <= before) return; // a step forward must not end where it began
        land(k);
      });
    },
    [duration, hls, canLand, source, keyframeAt],
  );

  const skip = useCallback((seconds: number) => seekTo((hold.current?.time ?? getRealTime()) + seconds), [getRealTime, seekTo]);

  const togglePlay = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) video.play().catch(() => {});
    else video.pause();
  }, []);

  /** One picture on or back; stops first. */
  const step = useCallback(
    (direction: 1 | -1) => {
      const video = videoRef.current;
      if (!video) return;
      video.pause();
      hold.current = null;
      video.currentTime = Math.max(0, video.currentTime + direction / (source?.video.frameRate || 24) + direction * 0.001);
    },
    [source],
  );

  const changeAudio = useCallback(
    (track: AudioTrack) => {
      if (!source) return;
      setAudioTrack(track);
      store(trackKey(basePath), String(track.index));
      if (track.language) store(LANGUAGE_KEY, track.language);
      avoid.current.clear();
      load(source, track, maxWidth, at.current, isPlaying);
    },
    [source, basePath, maxWidth, isPlaying, load],
  );

  const changeResolution = useCallback(
    async (width: number) => {
      const time = at.current;
      if (hls.session.current) {
        const video = videoRef.current!;
        freeze();
        const started = await hls.start(basePath, { disc, at: time, maxWidth: width || 2560 });
        if (started.hlsUrl) await hls.show(started.hlsUrl);
        else video.src = started.directUrl!;
        video.play().catch(() => {});
      } else if (source) {
        avoid.current.clear();
        load(source, audioTrack, width, time, isPlaying);
      }
    },
    [hls, freeze, basePath, disc, source, audioTrack, isPlaying, load],
  );

  return {
    videoRef,
    freezeCanvasRef,
    source,
    playbackMode: mode,
    encoderName,
    audioTrack,
    currentTime,
    setCurrentTime,
    duration,
    buffered,
    isPlaying,
    waiting: waiting && !failed,
    failed,
    getRealTime,
    seekTo,
    prepareSeek,
    skip,
    step,
    togglePlay,
    changeAudio,
    changeResolution,
    /** Times cannot be trusted right now. */
    seekingRef: hls.seeking,
  };
}
