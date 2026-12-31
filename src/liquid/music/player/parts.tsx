"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ComponentPropsWithRef, type CSSProperties } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { Heart, Music, Pause, Play, Repeat, Repeat1, Shuffle, SkipBack, SkipForward, Volume1, Volume2, VolumeX } from "lucide-react";
import { resolveImageSrc } from "@/lib/image-utils";
import { cn } from "@/lib/utils";
import { useMusicPlayer, type PlayerTrack } from "@/providers/music-player-provider";
import { Glass } from "../../glass";
import styles from "./player.module.css";

const useIsoLayoutEffect = typeof window === "undefined" ? () => undefined : useLayoutEffect;

export const clock = (s: number) => {
  const n = Number.isFinite(s) && s > 0 ? Math.floor(s) : 0;
  const h = Math.floor(n / 3600);
  const m = Math.floor(n / 60) % 60;
  return `${h ? `${h}:${String(m).padStart(2, "0")}` : m}:${String(n % 60).padStart(2, "0")}`;
};

export function Key({ label, on, className, children, ...rest }: { label: string; on?: boolean } & ComponentPropsWithRef<"button">) {
  return (
    <button type="button" aria-label={label} title={label} data-on={on || undefined} className={cn("focus-ring", styles.key, className)} {...rest}>
      {children}
    </button>
  );
}

// ── Record ──

interface DiscProps {
  track: PlayerTrack;
  turning: boolean;
  /** Width the cover is asked for, px. */
  size: number;
  className?: string;
}

/** The record. Grooves and label turn, the light on it stays where the lamp is. */
export function Disc({ track, turning, size, className }: DiscProps) {
  const cover = track.coverPath;
  return (
    <div data-disc className={cn(styles.disc, className)}>
      <div data-turn className={styles.turn} style={{ animationPlayState: turning ? "running" : "paused" }}>
        <span key={cover ?? ""} className={styles.label} style={track.coverBlur ? { backgroundImage: `url(${track.coverBlur})` } : undefined}>
          {cover ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={resolveImageSrc(cover, size)} alt="" draggable={false} />
          ) : (
            <Music aria-hidden />
          )}
        </span>
        <span className={styles.hole} />
      </div>
    </div>
  );
}

const turnOf = (disc: Element | null | undefined) => disc?.querySelector("[data-turn]")?.getAnimations()[0];
/** Two pictures of one record have to stand at the same angle. */
export function alignDiscs(disc: Element | null | undefined, to: Element | null | undefined) {
  const a = turnOf(disc);
  const b = turnOf(to);
  if (a && b) a.currentTime = b.currentTime;
}

// ── Transport ──

export function Transport({ all }: { all?: boolean }) {
  const t = useTranslations("musicPlayer");
  const { isPlaying, shuffle, repeat, toggle, next, prev, toggleShuffle, cycleRepeat } = useMusicPlayer();
  return (
    <div className={styles.transport}>
      {all && (
        <Key label={t("shuffle")} on={shuffle} aria-pressed={shuffle} onClick={toggleShuffle}>
          <Shuffle />
        </Key>
      )}
      <Key label={t("previous")} className={styles.skip} onClick={prev}>
        <SkipBack />
      </Key>
      <button type="button" aria-label={isPlaying ? t("pause") : t("play")} className={cn("focus-ring", styles.play)} onClick={toggle}>
        {isPlaying ? <Pause /> : <Play data-play />}
      </button>
      <Key label={t("next")} className={styles.skip} onClick={next}>
        <SkipForward />
      </Key>
      {all && (
        <Key label={t(repeat === "one" ? "repeatOne" : repeat === "all" ? "repeatAll" : "repeatOff")} on={repeat !== "off"} onClick={cycleRepeat}>
          {repeat === "one" ? <Repeat1 /> : <Repeat />}
        </Key>
      )}
    </div>
  );
}

// ── Position ──

const STEP = 5;

/** Glass tube with the played part as liquid in it, and the times at its ends. */
export function Tube({ children }: { children?: React.ReactNode }) {
  const t = useTranslations("musicPlayer");
  const { currentTime, duration, currentTrack, isPlaying, seek } = useMusicPlayer();
  const tube = useRef<HTMLDivElement>(null);
  const liquid = useRef<HTMLDivElement>(null);
  const head = useRef<HTMLDivElement>(null);
  const last = useRef(0);
  const [drag, setDrag] = useState<number | null>(null); // 0..1
  const [hover, setHover] = useState<number | null>(null);

  const of = duration || currentTrack?.durationSeconds || 0;
  const now = drag !== null ? drag * of : Math.min(currentTime, of || currentTime);
  const part = of ? now / of : 0;

  // The element reports its time four times a second; the liquid flows on in between.
  useIsoLayoutEffect(() => {
    const on = drag === null && isPlaying && now >= last.current && now - last.current < 1.2;
    last.current = now;
    for (const el of [liquid.current, head.current]) {
      if (!el) continue;
      el.style.transition = on ? "transform 0.27s linear" : "none";
      el.style.transform = `translateX(${(part - 1) * 100}%)`;
    }
  }, [now, part, drag, isPlaying]);

  const at = (e: React.PointerEvent) => {
    const r = tube.current?.getBoundingClientRect();
    return r?.width ? Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) : 0;
  };
  const end = (e: React.PointerEvent, go: boolean) => {
    if (drag === null) return;
    if (go) seek(at(e) * of);
    setDrag(null);
  };
  const hint = drag ?? hover;

  return (
    <div className={styles.line}>
      <span className={styles.time}>{clock(now)}</span>
      <div
        ref={tube} role="slider" tabIndex={0} className={cn("focus-ring", styles.tube)} data-drag={drag !== null || undefined}
        aria-label={t("position")} aria-valuemin={0} aria-valuemax={Math.round(of)} aria-valuenow={Math.round(now)} aria-valuetext={t("timeOf", { now: clock(now), total: clock(of) })}
        onPointerDown={(e) => {
          if (e.button || !of) return;
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            // made-up pointers have nothing to capture
          }
          setDrag(at(e));
        }}
        onPointerMove={(e) => {
          if (drag !== null) setDrag(at(e));
          else if (e.pointerType === "mouse") setHover(at(e));
        }}
        onPointerUp={(e) => end(e, true)}
        onPointerCancel={(e) => end(e, false)}
        onPointerLeave={() => setHover(null)}
        onKeyDown={(e) => {
          const to = { ArrowLeft: now - STEP, ArrowDown: now - STEP, ArrowRight: now + STEP, ArrowUp: now + STEP, Home: 0, End: of - 1 }[e.key];
          if (to === undefined || e.altKey || e.ctrlKey || e.metaKey) return;
          e.preventDefault();
          e.stopPropagation();
          seek(to);
        }}
      >
        <div className={styles.glassTube}>
          <div ref={liquid} className={styles.liquid} />
        </div>
        <div ref={head} className={styles.head} />
        {hint !== null && of > 0 && (
          <div className={styles.hint} style={{ left: `${hint * 100}%` }}>
            {clock(hint * of)}
          </div>
        )}
        {children}
      </div>
      <span className={styles.time}>{clock(of)}</span>
    </div>
  );
}

// ── Sound ──

let before = 1; // volume to come back to after muting

export function useVolume() {
  const { volume, setVolume } = useMusicPlayer();
  const mute = () => {
    if (volume > 0) before = volume;
    setVolume(volume > 0 ? 0 : before);
  };
  return { volume, setVolume, mute, Icon: volume === 0 ? VolumeX : volume < 0.5 ? Volume1 : Volume2 };
}

function VolumeRange({ vertical }: { vertical?: boolean }) {
  const t = useTranslations("musicPlayer");
  const { volume, setVolume } = useVolume();
  return (
    <input
      type="range" min={0} max={1} step={0.01} value={volume} aria-label={t("volume")} aria-valuetext={`${Math.round(volume * 100)}%`}
      aria-orientation={vertical ? "vertical" : undefined} data-vertical={vertical || undefined}
      className={cn("focus-ring", styles.range)} style={{ "--p": `${volume * 100}%` } as CSSProperties}
      onChange={(e) => setVolume(Number(e.target.value))}
    />
  );
}

/** Slider beside its button (phone). */
export function VolumeRow() {
  const t = useTranslations("musicPlayer");
  const { volume, mute, Icon } = useVolume();
  return (
    <div className={styles.volumeRow}>
      <Key label={volume ? t("mute") : t("unmute")} onClick={mute}>
        <Icon />
      </Key>
      <VolumeRange />
    </div>
  );
}

/** Button in a bar: the slider stands above it on hover, a click mutes. By touch a tap brings the slider. */
export function Volume() {
  const t = useTranslations("musicPlayer");
  const { volume, mute, Icon } = useVolume();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const touch = useRef(false);

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !root.current?.contains(e.target as Node) && setOpen(false);
    addEventListener("pointerdown", away, true);
    return () => removeEventListener("pointerdown", away, true);
  }, [open]);

  return (
    <div
      ref={root} className={styles.volume}
      onPointerEnter={(e) => e.pointerType === "mouse" && setOpen(true)}
      onPointerLeave={(e) => e.pointerType === "mouse" && !e.buttons && setOpen(false)}
      onFocus={(e) => (e.target as HTMLElement).matches(":focus-visible") && setOpen(true)}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setOpen(false)}
    >
      <Key
        label={volume ? t("mute") : t("unmute")} title={undefined}
        onPointerDown={(e) => {
          touch.current = e.pointerType !== "mouse";
        }}
        onClick={(e) => (touch.current && e.detail ? setOpen(!open) : mute())}
      >
        <Icon />
      </Key>
      {open && (
        <div className={styles.volumeHold}>
          <Glass shape="panel" className={styles.volumePanel}>
            <VolumeRange vertical />
          </Glass>
        </div>
      )}
    </div>
  );
}

// ── Favourite ──

export function Favourite({ id }: { id: string }) {
  const t = useTranslations("musicPlayer");
  const qc = useQueryClient();
  const key = ["music-track-user-data", id];
  const { data } = useQuery<{ isFavorite: boolean }>({
    queryKey: key,
    queryFn: () => fetch(`/api/music/tracks/${id}/user-data`).then((r) => r.json()),
  });
  const on = data?.isFavorite ?? false;
  const save = useMutation({
    mutationFn: async (isFavorite: boolean) => {
      const r = await fetch(`/api/music/tracks/${id}/user-data`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ isFavorite }) });
      if (!r.ok) throw new Error(String(r.status));
    },
    onMutate: (isFavorite) => qc.setQueryData(key, (d: object | undefined) => ({ ...d, isFavorite })),
    // the lists with hearts of their own as well
    onSettled: () => qc.invalidateQueries({ predicate: (q) => /^music-(track|album|song)/.test(String(q.queryKey[0])) }),
  });
  return (
    <Key label={on ? t("unfavorite") : t("favorite")} aria-pressed={on} className={styles.heart} onClick={() => save.mutate(!on)}>
      <Heart />
    </Key>
  );
}
