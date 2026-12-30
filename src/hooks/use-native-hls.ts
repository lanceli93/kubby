"use client";

import { useCallback, useEffect, useRef, type RefObject } from "react";

/**
 * iPhone and iPad: HLS on a session of the server
 * (lib/transcode/transcode-manager.ts). A session starts where it was asked
 * to, so its times are off by that; everything else plays files or pipes.
 */

interface Started {
  sessionId?: string;
  hlsUrl?: string;
  directUrl?: string;
  mode: "direct" | "remux" | "transcode";
  videoCodec?: string | null;
  encoder?: string;
  durationSeconds?: number;
  actualStartSeconds?: number;
}

const CONFIG = { maxBufferLength: 30, maxMaxBufferLength: 60, startPosition: 0 };

export function useNativeHls(videoRef: RefObject<HTMLVideoElement | null>, showOsd: (message: string) => void) {
  const session = useRef<string | null>(null);
  const offset = useRef(0);
  /** Between two sessions the element's time means nothing. */
  const seeking = useRef(false);
  const inFlight = useRef(false);
  const queued = useRef<number | null>(null);
  const debounce = useRef<ReturnType<typeof setTimeout>>(undefined);

  const player = useRef<{ destroy(): void } | null>(null);
  const hevc = useRef(false);

  /** Safari's own player where it has to be, for HEVC; hls.js where it runs. */
  const show = useCallback(async (url: string) => {
    const video = videoRef.current;
    if (!video) return;
    const { default: Hls } = await import("hls.js");
    player.current?.destroy();
    player.current = null;
    if (Hls.isSupported() && !(hevc.current && video.canPlayType("application/vnd.apple.mpegurl"))) {
      const hls = new Hls(CONFIG);
      player.current = hls;
      hls.loadSource(url);
      hls.attachMedia(video);
    } else video.src = url;
  }, [videoRef]);

  const stop = useCallback(() => {
    player.current?.destroy();
    player.current = null;
    clearTimeout(debounce.current);
    if (session.current) void fetch(`/api/stream/${session.current}`, { method: "DELETE", keepalive: true }).catch(() => {});
    session.current = null;
    offset.current = 0;
    seeking.current = false;
    queued.current = null;
  }, []);

  const start = useCallback(
    async (basePath: string, o: { disc: number | null; at: number; maxWidth: number }): Promise<Started> => {
      stop();
      const q = new URLSearchParams({ noHevc: "1" });
      if (o.disc !== null) q.set("disc", String(o.disc));
      if (o.at > 0) q.set("startAt", String(Math.floor(o.at)));
      if (o.maxWidth > 0) q.set("maxWidth", String(o.maxWidth));
      const r = await fetch(`${basePath}/stream/decide?${q}`);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const data: Started = await r.json();
      if (data.sessionId) {
        session.current = data.sessionId;
        hevc.current = /^(hevc|h265)$/i.test(data.videoCodec ?? "");
        offset.current = o.at > 0 ? (data.actualStartSeconds ?? o.at) : 0;
      }
      return data;
    },
    [stop],
  );

  const seek = useCallback(
    function seek(to: number) {
      const video = videoRef.current;
      if (!video || !session.current) return;
      const local = to - offset.current;
      const end = video.seekable.length ? video.seekable.end(video.seekable.length - 1) : 0;
      if (!seeking.current && local >= 0 && local <= end) {
        video.currentTime = local;
        return;
      }
      seeking.current = true;
      offset.current = to;
      showOsd("…");
      // The old session is gone once the server has the request, so its answer must not be missed
      if (inFlight.current) {
        queued.current = to;
        return;
      }
      clearTimeout(debounce.current);
      debounce.current = setTimeout(async () => {
        inFlight.current = true;
        try {
          const r = await fetch(`/api/stream/${session.current}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "seek", seekToSeconds: to }) });
          if (r.ok && videoRef.current) {
            const data: Started = await r.json();
            session.current = data.sessionId!;
            offset.current = data.actualStartSeconds ?? to;
            await show(data.hlsUrl!);
            videoRef.current?.play().catch(() => {});
          }
        } catch {
          // the next jump tries again
        }
        seeking.current = false;
        inFlight.current = false;
        const next = queued.current;
        queued.current = null;
        if (next !== null) seek(next);
      }, 200);
    },
    [videoRef, showOsd, show],
  );

  useEffect(() => {
    const beat = setInterval(() => {
      if (session.current) void fetch(`/api/stream/${session.current}`, { method: "PATCH" }).catch(() => {});
    }, 30_000);
    addEventListener("beforeunload", stop);
    return () => {
      clearInterval(beat);
      removeEventListener("beforeunload", stop);
      stop();
    };
  }, [stop]);

  return { session, offset, seeking, start, show, stop, seek };
}
