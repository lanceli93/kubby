"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Play as PlayIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { GlassButton } from "@/liquid/glass";
import { useUnderSlab } from "@/liquid/stage/hooks";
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

/** Previous, play, next: three drops that melt into each other. */
export function PlayCluster({ play, resume, prev, next, onStep }: Props) {
  const t = useTranslations("detail");
  const tm = useTranslations("movies");
  const from = resume ? `${resume.label ? `${resume.label} ` : ""}${clock(resume.seconds)}` : "";
  const label = play.external ? tm("playExternal", { player: play.player ?? "" }) : resume ? t("resumeFrom", { time: from }) : tm("play");
  const start = () => play.play(resume ? { disc: resume.disc, t: resume.seconds } : { disc: 1, t: 0 });

  // on phones a small drop stays within reach once the big one has scrolled away
  const box = useRef<HTMLDivElement>(null);
  const [away, setAway] = useState(false);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setAway(!e.isIntersecting), { rootMargin: "-64px 0px 0px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const under = useUnderSlab<HTMLDivElement>(); // on phones the lens opens over these

  return (
    <div ref={box} className={styles.cluster}>
      <div ref={under} className={styles.orbs}>
        <GlassButton
          layer="stage" group="play" icon={<ChevronLeft />} label={prev ? t("previousFilm", { title: prev }) : t("previous")} className={styles.side}
          disabled={!prev} data-glass-hidden={!prev || undefined} onClick={() => onStep(-1)}
        />
        <GlassButton
          layer="stage" group="play" icon={<PlayIcon className="fill-white" />} label={label} className={styles.main} data-play
          onClick={start}
        />
        <GlassButton
          layer="stage" group="play" icon={<ChevronRight />} label={next ? t("nextFilm", { title: next }) : t("next")} className={styles.side}
          disabled={!next} data-glass-hidden={!next || undefined} onClick={() => onStep(1)}
        />
      </div>
      <GlassButton size="lg" icon={<PlayIcon className="fill-white" />} label={label} className={styles.mini} data-away={away || undefined} inert={!away} onClick={start} />
      <p className={styles.resume}>
        {resume && (
          <>
            <span>{t("resumeFrom", { time: from })}</span>
            <button type="button" className="focus-ring" onClick={() => play.play({ disc: 1, t: 0 })}>{t("fromStart")}</button>
          </>
        )}
        {!resume && play.external && <span>{t("opensIn", { player: play.player ?? "" })}</span>}
      </p>
    </div>
  );
}
