"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useErrorToast } from "@/components/shared/use-error-toast";
import { useIsAdmin } from "@/hooks/use-is-admin";
import { resolveImageSrc } from "@/lib/image-utils";
import { musicPlayer } from "@/providers/music-player-provider";
import { Edges } from "../detail/play-cluster";
import { Section } from "../detail/section";
import { usePageKeys } from "../detail/use-page";
import { PosterStrip, SceneFacts, SceneFrame, SceneText, SceneTitle, type StripEntry } from "../scene";
import { sceneOf, useLiquidStage, useStageScene } from "../stage/liquid-stage";
import { useUnderSlab } from "../stage/hooks";
import { useView } from "../stage/view";
import { MUSIC } from "../wall/domain";
import { ItemMenu, type MenuRequest } from "../wall/item-menu";
import { toItem } from "../wall/items";
import { useWallActions } from "../wall/use-actions";
import { useItemText } from "../wall/use-item-text";
import { Actions } from "./actions";
import { listen, tracksOf, useArtist, useNow } from "./data";
import { albumEntry, artistEntry } from "./entries";
import { Missing } from "./missing";
import { useNeighbours } from "./use-neighbours";
import styles from "./music.module.css";

export function ArtistPage({ id }: { id: string }) {
  const t = useTranslations("musicPages");
  const tm = useTranslations("music");
  const router = useRouter();
  const client = useQueryClient();
  const isAdmin = useIsAdmin();
  const { artist, partial, missing, failed, retry } = useArtist(id);
  const { showError, errorToast } = useErrorToast();
  const actions = useWallActions();
  const text = useItemText(MUSIC);
  const now = useNow();
  const phone = useView().w < 768;
  const under = useUnderSlab<HTMLDivElement>();
  const [host, setHost] = useState<HTMLElement | null>(null);
  const [menu, setMenu] = useState<MenuRequest | null>(null);

  const entry = useMemo(() => artist && artistEntry(artist), [artist]);
  const item = useMemo(() => entry && toItem(entry, text, undefined, true), [entry, text]);
  useStageScene(item && { ...sceneOf(item), scrim: "even" });
  const stage = useLiquidStage();
  const { prev, next, step } = useNeighbours("artist", id);

  const albums = useMemo(() => (artist?.albums ?? []).map((a) => albumEntry({ ...a, artistName: artist?.name })), [artist]);
  const entries = useMemo<StripEntry[]>(
    () => albums.map((e) => ({
      item: toItem(e, text, undefined), href: `/music/albums/${e.movie.id}`, label: [e.movie.title, e.movie.year].filter(Boolean).join(", "),
      caption: [e.movie.title, [e.movie.year, e.movie.trackCount && t("songs", { count: e.movie.trackCount })].filter(Boolean).join(" · ")],
    })),
    [albums, text, t],
  );

  const on = !!now.id && albums.some((e) => e.movie.id === now.albumId);
  const start = (shuffled: boolean) => void tracksOf(client, "artist", id).then((q) => listen(q, 0, shuffled), () => showError(t("noSound")));
  // the space bar belongs to the player once something is in it
  usePageKeys(host, step, () => (now.id ? musicPlayer.toggle() : start(false)));

  if (failed && !artist) return <Missing text={t(missing ? "artistMissing" : "failed")} onRetry={missing ? null : retry} back="/music?tab=artists" />;
  const count = partial ? (artist?.albumCount ?? 0) : albums.length;
  return (
    <div ref={setHost} className={styles.page} data-kind="artist">
      <SceneFrame scroll id={id} ready={!!artist} fallback={artist?.imagePath ?? artist?.coverPath}>
        {artist && (
          <>
            <div className={styles.artist}>
              <div ref={under} className={styles.who}>
                <SceneTitle id={id}>{artist.name}</SceneTitle>
                <SceneFacts items={[count > 0 && t("albums", { count }), !!artist.trackCount && t("songs", { count: artist.trackCount })]} />
                {artist.overview && <SceneText>{artist.overview}</SceneText>}
                <Actions on={on} playing={on && now.playing} disabled={!artist.trackCount} onPlay={start} onMenu={isAdmin && entry ? (x, y) => setMenu({ entry, x, y, here: true }) : null} />
              </div>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {artist.imagePath && <img src={resolveImageSrc(artist.imagePath, 640)} alt={artist.name} className={styles.portrait} draggable={false} />}
            </div>
            {albums.length > 0 && (
              <Section
                id="albums" title={tm("albums")}
                onContextMenu={(e) => {
                  const i = Number((e.target as HTMLElement).closest("[role=listitem]")?.querySelector<HTMLElement>("[data-tile]")?.dataset.tile ?? -1);
                  if (i < 0) return;
                  e.preventDefault();
                  setMenu({ entry: albums[i], x: e.clientX, y: e.clientY });
                }}
              >
                <PosterStrip label={tm("albums")} aspect={1} columns={2} wrap={{ cell: 11 }} entries={entries} onOpen={(i, el) => stage.open(sceneOf(entries[i].item), el)} />
              </Section>
            )}
            {!phone && <Edges prev={prev} next={next} onStep={step} />}
          </>
        )}
      </SceneFrame>
      <ItemMenu request={menu} onClose={() => setMenu(null)} actions={actions} onRemoved={(gone) => gone === id && router.replace("/music?tab=artists")} />
      {errorToast}
      {actions.errorToast}
    </div>
  );
}
