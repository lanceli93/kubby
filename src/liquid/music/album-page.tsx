"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ChevronLeft, ChevronRight, Music } from "lucide-react";
import { useErrorToast } from "@/components/shared/use-error-toast";
import { useIsAdmin } from "@/hooks/use-is-admin";
import { resolveImageSrc } from "@/lib/image-utils";
import { musicPlayer } from "@/providers/music-player-provider";
import { Edges } from "../detail/play-cluster";
import { GlassButton } from "../glass";
import { overlayOpen, SceneFrame } from "../scene";
import { useStageSleeve } from "../stage/hooks";
import { sceneOf, useLiquidStage, useStageScene } from "../stage/liquid-stage";
import { sleeveBox, useView } from "../stage/view";
import { MUSIC } from "../wall/domain";
import { ItemMenu, type MenuRequest } from "../wall/item-menu";
import { toItem } from "../wall/items";
import { useWallActions } from "../wall/use-actions";
import { useItemText } from "../wall/use-item-text";
import { Actions } from "./actions";
import { listen, toQueue, useAlbum, useNow, useTrackFavorite } from "./data";
import { albumEntry } from "./entries";
import { minutes } from "./format";
import { Missing } from "./missing";
import { Disc } from "./player/parts";
import { TrackList, type TrackListHandle } from "./track-list";
import { TrackMenu, type TrackRequest } from "./track-menu";
import type { Track } from "./types";
import { useNeighbours } from "./use-neighbours";
import styles from "./music.module.css";

/**
 * An album: its sleeve on the left with the record half out of it, the songs on
 * the right. The stage draws the sleeve, so that it is the very cover that came
 * flying from the wall; the record is DOM and shows only where the sleeve ends.
 */
export function AlbumPage({ id }: { id: string }) {
  const t = useTranslations("musicPages");
  const tm = useTranslations("music");
  const router = useRouter();
  const isAdmin = useIsAdmin();
  const { album, partial, missing, failed, retry } = useAlbum(id);
  const { showError, errorToast } = useErrorToast();
  const actions = useWallActions();
  const text = useItemText(MUSIC);
  const view = useView();
  const phone = view.w < 768;
  const now = useNow();
  const [menu, setMenu] = useState<MenuRequest | null>(null);
  const [asked, setAsked] = useState<TrackRequest | null>(null);
  const list = useRef<TrackListHandle>(null);

  const entry = useMemo(() => album && albumEntry({ ...album, artistId: album.artists[0]?.id, artistName: album.artists.map((a) => a.name).join(", "), trackCount: partial ? album.trackCount : album.tracks.length }), [album, partial]);
  const item = useMemo(() => entry && toItem(entry, text, undefined, true), [entry, text]);
  useStageScene(item && { ...sceneOf(item), scrim: "even" });
  const stage = useLiquidStage();
  const flat = stage.status === "unsupported";
  const sleeve = useStageSleeve();
  const { prev, next, step } = useNeighbours("album", id);
  const favorite = useTrackFavorite(useCallback(() => showError(tm("saveFailed")), [showError, tm]));

  const tracks = album?.tracks;
  const at = useCallback((i: number) => tracks?.[i] ?? null, [tracks]);
  const start = useCallback(
    (from: number, shuffled = false) => {
      if (album) listen(toQueue(album.tracks, album), from, shuffled);
    },
    [album],
  );
  const onPlay = useCallback(
    (i: number) => {
      const s = musicPlayer.state();
      if (s.queue[s.index]?.id === tracks?.[i].id) musicPlayer.toggle();
      else start(i);
    },
    [tracks, start],
  );
  const onMenu = useCallback((track: Track, x: number, y: number) => setAsked({ track, x, y }), []);
  const here = now.albumId === id;

  // ── keys: left and right step, up and down walk through the songs, Enter plays
  const keys = (e: KeyboardEvent) => {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || overlayOpen()) return;
    const el = e.target as HTMLElement;
    if (el.closest?.("input, textarea, select, [contenteditable=true]")) return;
    const focused = el.closest?.<HTMLElement>("a, button");
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") step(e.key === "ArrowRight" ? 1 : -1);
    else if (e.key === "ArrowUp" || e.key === "ArrowDown") list.current?.focus();
    else if ((e.key === "Enter" || (e.key === " " && !now.id)) && !focused) start(0);
    else if (e.key === "Escape") {
      if (el.closest?.("[data-row]")) el.blur();
      else if (history.length > 1) router.back(); // one step, like the button at the top
      else stage.back();
    } else return;
    e.preventDefault();
  };
  const onKey = useRef(keys);
  useEffect(() => {
    onKey.current = keys;
  });
  useEffect(() => {
    const f = (e: KeyboardEvent) => onKey.current(e);
    addEventListener("keydown", f);
    return () => removeEventListener("keydown", f);
  }, []);

  if (failed && !album) return <Missing text={t(missing ? "albumMissing" : "failed")} onRetry={missing ? null : retry} back="/music" />;

  const box = sleeveBox(view);
  const length = album ? minutes(album.tracks) : 0;
  const count = partial ? (album?.trackCount ?? 0) : (tracks?.length ?? 0);
  const facts = album && [
    album.year, count > 0 && t("songs", { count }), length > 0 && (length >= 60 ? t("hours", { h: Math.floor(length / 60), m: length % 60 }) : t("minutes", { m: length })),
  ].filter(Boolean);
  return (
    <div className={styles.page} data-kind="album" style={{ "--s": `${box.w}px`, "--x": `${box.x}px`, "--y": `${box.y}px` } as React.CSSProperties}>
      <SceneFrame id={id} ready={!!album} fallback={album?.coverPath}>
        {album && item && (
          <>
            <div className={styles.record} aria-hidden>
              <div className={styles.slide}>
                <Disc track={{ id, title: album.title, coverPath: album.coverPath, coverBlur: album.coverBlur }} turning={here && now.playing} size={480} />
              </div>
            </div>
            <div ref={sleeve} className={styles.sleeve} role="img" aria-label={t("coverOf", { title: album.title })}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {flat && (album.coverPath ? <img src={resolveImageSrc(album.coverPath, 1024)} alt="" /> : <Music aria-hidden />)}
            </div>
            <div className={styles.info}>
              <h1>{album.title}</h1>
              {album.artists.length > 0 && (
                <p className={styles.by}>
                  {album.artists.map((a) => (
                    <a
                      key={a.id} href={`/music/artists/${a.id}`} className="focus-ring"
                      onClick={(e) => {
                        if (e.metaKey || e.ctrlKey || e.shiftKey) return;
                        e.preventDefault();
                        stage.open({ id: a.id, kind: "artist", still: null, poster: item.poster, blur: item.blur, scrim: "even" }) /* their own picture follows */;
                      }}
                    >
                      {a.name}
                    </a>
                  ))}
                </p>
              )}
              <p className={styles.facts}>{facts?.map((f, i) => <span key={i}>{f}</span>)}</p>
              {album.genres.length > 0 && <p className={styles.genres}>{album.genres.join(" · ")}</p>}
              <Actions
                on={here} playing={here && now.playing} disabled={!count} onPlay={(shuffled) => start(0, shuffled)}
                onMenu={isAdmin && entry ? (x, y) => setMenu({ entry, x, y, here: true }) : null}
              >
                {phone && (prev || next) && (
                  <span className={styles.steps}>
                    <GlassButton layer="stage" group="step" icon={<ChevronLeft />} label={prev ?? t("previous")} disabled={!prev} onClick={() => step(-1)} />
                    <GlassButton layer="stage" group="step" icon={<ChevronRight />} label={next ?? t("next")} disabled={!next} onClick={() => step(1)} />
                  </span>
                )}
              </Actions>
            </div>
            <div className={styles.tracks} data-list-scroll={phone ? undefined : ""}>
              <TrackList
                ref={list} label={t("songsOf", { title: album.title })} count={count} at={at} look="album" albumArtist={album.artists.map((a) => a.name).join(", ")}
                onPlay={onPlay} onFavorite={favorite} onMenu={onMenu}
              />
            </div>
            {!phone && <Edges prev={prev} next={next} onStep={step} />}
          </>
        )}
      </SceneFrame>
      <ItemMenu request={menu} onClose={() => setMenu(null)} actions={actions} onRemoved={() => router.replace("/music")} />
      <TrackMenu request={asked} onClose={() => setAsked(null)} onPlay={(x) => start(tracks?.findIndex((r) => r.id === x.id) ?? 0)} onFavorite={favorite} onError={showError} />
      {errorToast}
      {actions.errorToast}
    </div>
  );
}
