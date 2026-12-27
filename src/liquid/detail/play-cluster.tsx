"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Play as PlayIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useIsMobile } from "@/hooks/use-mobile";
import { GlassButton } from "@/liquid/glass";
import { PlayerPicker } from "@/liquid/player/player-picker";
import { useUnderSlab } from "@/liquid/stage/hooks";
import { cn } from "@/lib/utils";
import { clock } from "./format";
import type { Play } from "./use-play";
import styles from "./detail.module.css";

interface Props {
  play: Play;
  /** Where playback goes on; null = from the start. */
  resume: { disc: number; seconds: number; label: string | null } | null;
  prev: string | null;
  next: string | null;
  onStep: (dir: 1 | -1) => void;
}

/** True once the element has scrolled up to the header (`top` px). */
export function useScrolledAway<T extends HTMLElement>(top: number) {
  const ref = useRef<T>(null);
  const [away, setAway] = useState(false);
  useEffect(() => {
    if (!ref.current) return;
    const io = new IntersectionObserver(([e]) => setAway(e.intersectionRatio < 0.98 && e.boundingClientRect.top < top), { rootMargin: `-${top}px 0px 0px 0px`, threshold: [0, 0.98] });
    io.observe(ref.current);
    return () => io.disconnect();
  }, [top]);
  return [ref, away] as const;
}

/**
 * Play. On desktop one drop at the head of the tube with the name of the player
 * melted onto it, on phones previous, play and next as three drops.
 */
export function PlayCluster({ play, resume, prev, next, onStep }: Props) {
  const t = useTranslations("detail");
  const tm = useTranslations("movies");
  const phone = useIsMobile();
  const player = play.choice.current;
  const from = resume ? `${resume.label ? `${resume.label} ` : ""}${clock(resume.seconds)}` : "";
  const label = player !== "web" ? tm("playExternal", { player }) : resume ? t("resumeFrom", { time: from }) : tm("play");
  const at = resume ? { disc: resume.disc, t: resume.seconds } : { disc: 1, t: 0 };
  const start = () => play.play(at);

  // a small drop stays within reach once the big one has scrolled away
  const [box, away] = useScrolledAway<HTMLDivElement>(phone ? 72 : 104);

  const under = useUnderSlab<HTMLDivElement>(); // on phones the lens opens over these

  const picker = (
    <PlayerPicker
      choice={play.choice} layer="stage" group={phone ? undefined : "play"} away={away} onlyWhenOn={phone} align={phone ? "center" : "start"}
      onOnce={(p) => play.play(at, p)} onFailed={play.notSaved} className={styles.player}
      sideOffset={phone ? 12 : 30} panelClassName={phone ? undefined : styles.players}
    />
  );

  return (
    <div className={styles.cluster} data-glass-hidden={away || undefined}>
      <div ref={box}>
        <div ref={under} className={styles.orbs}>
          {phone && (
            <GlassButton
              layer="stage" group="play" icon={<ChevronLeft />} label={prev ? t("previousFilm", { title: prev }) : t("previous")} className={styles.side}
              disabled={!prev} data-glass-hidden={!prev || undefined} onClick={() => onStep(-1)}
            />
          )}
          <GlassButton layer="stage" group="play" icon={<PlayIcon className="fill-white" />} label={label} className={styles.main} data-play onClick={start} />
          {phone && (
            <GlassButton
              layer="stage" group="play" icon={<ChevronRight />} label={next ? t("nextFilm", { title: next }) : t("next")} className={styles.side}
              disabled={!next} data-glass-hidden={!next || undefined} onClick={() => onStep(1)}
            />
          )}
          {!phone && picker}
        </div>
      </div>
      <GlassButton size="lg" icon={<PlayIcon className="fill-white" />} label={label} className={styles.mini} data-away={away || undefined} inert={!away} onClick={start} />
      <div className={styles.line}>
        {resume && (
          <p className={styles.resume}>
            <span>{t("resumeFrom", { time: from })}</span>
            <button type="button" className="focus-ring" onClick={() => play.play({ disc: 1, t: 0 })}>{t("fromStart")}</button>
          </p>
        )}
        {phone && picker}
      </div>
    </div>
  );
}

/** Desktop: previous and next film, in the margins. They show themselves once, then only near the pointer. */
export function Edges({ prev, next, onStep }: Pick<Props, "prev" | "next" | "onStep">) {
  const t = useTranslations("detail");
  const [near, setNear] = useState(0);
  useEffect(() => {
    const move = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      const d = innerWidth * 0.1;
      setNear(e.clientX < d ? -1 : e.clientX > innerWidth - d ? 1 : 0);
    };
    const out = () => setNear(0);
    window.addEventListener("pointermove", move, { passive: true });
    document.addEventListener("pointerleave", out);
    return () => {
      window.removeEventListener("pointermove", move);
      document.removeEventListener("pointerleave", out);
    };
  }, []);
  return (
    <>
      {([[-1, prev, "previousFilm", ChevronLeft], [1, next, "nextFilm", ChevronRight]] as const).map(
        ([dir, title, key, Icon]) =>
          title && (
            <button
              key={dir} type="button" tabIndex={-1} className={cn(styles.edge, dir > 0 && styles.edgeRight)} data-near={near === dir || undefined}
              title={t(key, { title })} aria-label={t(key, { title })} onClick={() => onStep(dir)}
            >
              <Icon />
            </button>
          ),
      )}
    </>
  );
}
