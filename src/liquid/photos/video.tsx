"use client";

import { useEffect, useRef, useState } from "react";
import Hls from "hls.js";
import { useTranslations } from "next-intl";
import { Maximize, Pause, Play, Volume2, VolumeX } from "lucide-react";
import { cn } from "@/lib/utils";
import { Glass } from "../glass";
import { duration } from "./format";
import { fileOf } from "./types";
import styles from "./photos.module.css";

/** iOS says it plays HEVC but fails on ranged MP4, so it gets HLS as well. */
function needsNoHevc() {
  if (/iPad|iPhone|iPod/.test(navigator.userAgent)) return true;
  const v = document.createElement("video");
  return !['video/mp4; codecs="hvc1"', 'video/mp4; codecs="hev1"', 'video/mp4; codecs="hvc1.1.6.L93.B0"'].some((c) => v.canPlayType(c));
}

/** Decides direct play or HLS, plays, and ends the server's session when it goes. */
export function PhotoVideo({ id, onElement }: { id: string; onElement: (v: HTMLVideoElement | null) => void }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    onElement(v);
    let alive = true;
    let hls: Hls | null = null;
    let session: string | null = null;
    const end = (s: string) => void fetch(`/api/stream/${s}`, { method: "DELETE", keepalive: true }).catch(() => {});
    const play = (src?: string) => {
      if (src) v.src = src;
      v.play().catch(() => {});
    };
    fetch(`/api/photos/${id}/stream/decide${needsNoHevc() ? "?noHevc=1" : ""}`)
      .then((r) => r.json())
      .then((d: { mode: string; directUrl?: string; hlsUrl?: string; sessionId?: string }) => {
        if (!alive) {
          if (d.sessionId) end(d.sessionId);
          return;
        }
        if (d.mode === "direct" || !d.hlsUrl) return play(d.directUrl ?? fileOf(id));
        session = d.sessionId ?? null;
        const native = v.canPlayType("application/vnd.apple.mpegurl");
        if (Hls.isSupported() && !(native && /iPad|iPhone|iPod/.test(navigator.userAgent))) {
          hls = new Hls({ maxBufferLength: 30, maxMaxBufferLength: 60 });
          hls.loadSource(d.hlsUrl);
          hls.attachMedia(v);
          hls.on(Hls.Events.MANIFEST_PARSED, () => play());
        } else if (native) play(d.hlsUrl);
      })
      .catch(() => alive && play(fileOf(id)));
    return () => {
      alive = false;
      onElement(null);
      v.pause();
      v.removeAttribute("src");
      v.load();
      hls?.destroy();
      if (session) end(session);
    };
  }, [id, onElement]);

  return (
    <>
      <video ref={ref} playsInline className={styles.sharp} data-layer="sharp" data-in={ready ? "" : undefined} onLoadedData={() => setReady(true)} onPlaying={() => setReady(true)} />
      {!ready && <span className={styles.spinner} />}
    </>
  );
}

/** Play, position, sound and full screen for the video in the viewer. */
export function VideoBar({ video: v }: { video: HTMLVideoElement }) {
  const t = useTranslations("photos");
  const [s, setS] = useState({ paused: true, at: 0, of: 0, muted: false });
  useEffect(() => {
    const read = () => setS({ paused: v.paused, at: v.currentTime, of: Number.isFinite(v.duration) ? v.duration : 0, muted: v.muted });
    read();
    const on = ["play", "pause", "timeupdate", "durationchange", "volumechange", "seeking", "ended"];
    for (const e of on) v.addEventListener(e, read);
    return () => {
      for (const e of on) v.removeEventListener(e, read);
    };
  }, [v]);
  const full = () => {
    const ios = v as HTMLVideoElement & { webkitEnterFullscreen?: () => void };
    if (v.requestFullscreen) void v.requestFullscreen().catch(() => {});
    else ios.webkitEnterFullscreen?.();
  };
  return (
    <Glass shape="pill" data-chrome className={cn(styles.chrome, styles.player)}>
      <button type="button" className={cn("focus-ring", styles.tool)} aria-label={s.paused ? t("play") : t("pause")} onClick={() => togglePlay(v)}>
        {s.paused ? <Play className="fill-current" /> : <Pause className="fill-current" />}
      </button>
      <span className={styles.clock}>{duration(s.at)}</span>
      <input
        type="range" min={0} max={s.of || 1} step="any" value={Math.min(s.at, s.of || 1)} aria-label={t("seek")} aria-valuetext={duration(s.at)}
        onChange={(e) => seek(v, Number(e.target.value))}
        style={{ "--done": `${s.of ? (s.at / s.of) * 100 : 0}%` } as React.CSSProperties}
      />
      <span className={styles.clock}>{duration(s.of)}</span>
      <button type="button" className={cn("focus-ring", styles.tool)} aria-label={s.muted ? t("unmute") : t("mute")} onClick={() => setMuted(v, !s.muted)}>
        {s.muted ? <VolumeX /> : <Volume2 />}
      </button>
      <button type="button" className={cn("focus-ring", styles.tool)} aria-label={t("fullscreen")} onClick={full}>
        <Maximize />
      </button>
    </Glass>
  );
}

export function togglePlay(v: HTMLVideoElement) {
  if (v.paused) void v.play().catch(() => {});
  else v.pause();
}

function seek(v: HTMLVideoElement, to: number) {
  v.currentTime = to;
}

function setMuted(v: HTMLVideoElement, muted: boolean) {
  v.muted = muted;
}
