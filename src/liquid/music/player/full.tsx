"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { ChevronDown, ListMusic, X } from "lucide-react";
import { useMusicPlayer, type PlayerTrack } from "@/providers/music-player-provider";
import { Glass, GlassButton, GlassSegmented } from "../../glass";
import { Backdrop } from "./backdrop";
import { useFlight } from "./flight";
import { LyricsView, type Lyrics } from "./lyrics";
import { Disc, Favourite, Key, Transport, Tube, Volume, VolumeRow } from "./parts";
import { Queue } from "./queue";
import { Spectrum } from "./spectrum";
import { closeFull, usePhone } from "./view";
import styles from "./player.module.css";

type View = "cover" | "lyrics" | "queue";

interface Props {
  track: PlayerTrack;
  lyrics: Lyrics | null | undefined;
  open: boolean;
  onThere: () => void;
  onGone: () => void;
}

/** Stays in the page for `ms` after closing. */
function useLinger(open: boolean, ms: number) {
  const [there, setThere] = useState(open);
  if (open && !there) setThere(true);
  useEffect(() => {
    if (open || !there) return;
    const id = setTimeout(() => setThere(false), ms);
    return () => clearTimeout(id);
  }, [open, there, ms]);
  return there;
}

export function Full({ track, lyrics, open, onThere, onGone }: Props) {
  const t = useTranslations("musicPlayer");
  const { isPlaying, volume, stop } = useMusicPlayer();
  const root = useRef<HTMLDivElement>(null);
  const phone = usePhone();
  const [view, setView] = useState<View>("cover");
  const [queue, setQueue] = useState(false);
  const side = queue && !phone;
  const sideThere = useLinger(side, 150);
  const flight = useFlight(root, open, onThere, onGone);

  // While the next song's words are on their way the layout stays as it is.
  const [plain, setPlain] = useState(!lyrics);
  if (lyrics !== undefined && plain !== !lyrics) setPlain(!lyrics);

  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    root.current?.focus({ preventScroll: true });
    return () => back?.focus({ preventScroll: true });
  }, []);
  useKeys(root, open, () => (side ? setQueue(false) : closeFull()));
  const hand = usePull(root, open, flight);

  return (
    <div
      ref={root} role="dialog" aria-modal="true" aria-label={t("nowPlaying")} tabIndex={-1} inert={!open}
      data-state={open ? "open" : "closed"} data-glass-hidden={open ? undefined : ""} // no longer in the way of the page's keys
      className={`np ${styles.full}`} {...hand}
      // The mouse leaves no focus on a button: the space bar would press it again.
      onClick={(e) => e.detail > 0 && (e.target as Element).closest("button") && root.current?.focus({ preventScroll: true })}
    >
      <Backdrop src={track.coverBlur ?? null} />
      <GlassButton icon={<ChevronDown />} label={t("shrink")} className={styles.shrink} onClick={closeFull} />
      <GlassSegmented
        label={t("views")} value={view} onChange={setView} className={styles.views}
        items={[
          { value: "cover", label: t("cover") },
          { value: "lyrics", label: t("lyrics") },
          { value: "queue", label: t("queueShort") },
        ]}
      />
      <GlassButton icon={<X />} label={t("close")} className={styles.end} onClick={stop} />

      <div className={styles.body} data-plain={plain || undefined} data-view={view} onClick={() => setQueue(false)}>
        <div className={styles.record}>
          <div data-slot className={styles.slot}>
            <Disc track={track} turning={isPlaying} size={640} />
          </div>
          <div key={track.id} className={styles.meta}>
            <div>
              <h2>{track.title}</h2>
              {(track.artistName || track.albumTitle) && (
                <p>
                  {track.artistName}
                  {track.albumTitle && <span>{track.albumTitle}</span>}
                </p>
              )}
            </div>
            <Favourite id={track.id} />
          </div>
        </div>
        <div className={styles.lyricsBox}>
          <LyricsView key={track.id} lyrics={lyrics} />
        </div>
        {phone && view === "queue" && <Queue className={styles.queueView} />}
      </div>

      <div className={styles.deck}>
        <Glass shape="pill" className={styles.glass} />
        <Transport all />
        <Tube>
          <Spectrum blur={track.coverBlur} playing={isPlaying && open} volume={volume} className={styles.spectrum} />
        </Tube>
        <div className={styles.tools}>
          <Favourite id={track.id} />
          <Volume />
          <Key label={t("queue")} on={side} aria-expanded={side} onClick={() => setQueue(!queue)}>
            <ListMusic />
          </Key>
        </div>
        <VolumeRow />
      </div>

      {sideThere && !phone && (
        <Glass shape="panel" role="region" aria-label={t("queue")} data-closing={!side || undefined} className={styles.side}>
          <Queue />
        </Glass>
      )}
    </div>
  );
}

/** Space, arrows, Esc and a Tab that stays inside. */
function useKeys(root: React.RefObject<HTMLDivElement | null>, open: boolean, back: () => void) {
  const player = useMusicPlayer();
  const act = (e: KeyboardEvent) => {
    const el = root.current;
    const target = e.target as HTMLElement;
    if (!el || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === "Tab") {
      const all = [...el.querySelectorAll<HTMLElement>("button, input, [tabindex='0']")].filter((x) => x.tabIndex >= 0 && x.checkVisibility());
      const i = all.indexOf(document.activeElement as HTMLElement);
      if (i > 0 && i < all.length - 1) return;
      const to = e.shiftKey ? (i <= 0 ? all.length - 1 : i - 1) : i === all.length - 1 ? 0 : i + 1;
      all[to]?.focus();
    } else if (e.key === "Escape") back();
    else if (e.key === " ") {
      if (target !== el && target.closest("button")) return; // reached with Tab: it means that button
      if (!e.repeat) player.toggle();
    } else if (target.matches("input")) return;
    else if (e.key === "ArrowLeft" || e.key === "ArrowRight") player.seek(player.currentTime + (e.key === "ArrowRight" ? 5 : -5));
    else if (e.key === "ArrowUp" || e.key === "ArrowDown") player.setVolume(Math.round((player.volume + (e.key === "ArrowUp" ? 0.05 : -0.05)) * 100) / 100);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };
  const now = useRef(act);
  useEffect(() => {
    now.current = act;
  });
  useEffect(() => {
    if (!open) return;
    const f = (e: KeyboardEvent) => now.current(e);
    addEventListener("keydown", f, true);
    return () => removeEventListener("keydown", f, true);
  }, [open]);
}

/** Touch: pulling down takes the view back to the pill. Lists and sliders keep their own movement. */
function usePull(root: React.RefObject<HTMLDivElement | null>, open: boolean, { run, pull }: ReturnType<typeof useFlight>) {
  const from = useRef({ id: -1, x: 0, y: 0, on: false, v: 0, t: 0, last: 0 });
  const end = (e: React.PointerEvent) => {
    const f = from.current;
    if (e.pointerId !== f.id) return;
    f.id = -1;
    if (!f.on) return;
    f.on = false;
    const far = e.clientY - f.y;
    if (e.type === "pointerup" && (far > innerHeight * 0.16 || (far > 20 && f.v > 0.5))) closeFull();
    else run(1);
  };
  return {
    onPointerDown: (e: React.PointerEvent) => {
      if (!open || e.pointerType === "mouse" || !e.isPrimary || (e.target as Element).closest("[data-scrolls], [role=slider], input")) return;
      from.current = { id: e.pointerId, x: e.clientX, y: e.clientY, on: false, v: 0, t: e.timeStamp, last: e.clientY };
    },
    onPointerMove: (e: React.PointerEvent) => {
      const f = from.current;
      if (e.pointerId !== f.id) return;
      const dx = e.clientX - f.x;
      const dy = e.clientY - f.y;
      if (!f.on) {
        if (Math.hypot(dx, dy) < 9) return;
        if (dy < Math.abs(dx)) {
          f.id = -1;
          return;
        }
        f.on = true;
        try {
          root.current?.setPointerCapture(e.pointerId); // a button below the finger is not pressed
        } catch {
          // already released
        }
      }
      f.v = f.v * 0.6 + ((e.clientY - f.last) / Math.max(1, e.timeStamp - f.t)) * 0.4;
      f.t = e.timeStamp;
      f.last = e.clientY;
      pull(dy);
    },
    onPointerUp: end,
    onPointerCancel: end,
  };
}
