"use client";

import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { fileSize, codecName, channels, longDate } from "../detail/format";
import { Columns, Group, Links, Pairs, People } from "../detail/dossier";
import { KINDS } from "../domains";
import { SceneLink } from "../scene";
import { resolutionLabel } from "../wall/items";
import { lengthOf } from "./episodes";
import { useEpisodeWords } from "./words";
import type { Episode, Show } from "./types";
import styles from "../detail/detail.module.css";

interface MediaInfo {
  container: string | null;
  streams: { streamType: string; codec: string | null; width: number | null; height: number | null; channels: number | null }[];
}

interface Props {
  show: Show;
  /** The one the technical facts are read from. */
  sample: Episode | null;
  onMediaInfo: () => void;
}

export const filterHref = (s: Show, key: "genres" | "tags" | "studio", value: string) => `/tv?${s.mediaLibraryId ? `libraryId=${s.mediaLibraryId}&` : ""}${key}=${encodeURIComponent(value)}`;

/** Everything else that is known about the show, in columns. */
export function ShowDossier({ show: s, sample, onMediaInfo }: Props) {
  const t = useTranslations("show");
  const td = useTranslations("detail");
  const tm = useTranslations("movies");
  const tg = useTranslations("metadata");
  const words = useEpisodeWords();
  const locale = useLocale();
  const { data: media } = useQuery<MediaInfo>({
    queryKey: ["tv-episode-media-info", sample?.id],
    queryFn: async () => {
      const r = await fetch(`/api/tv/episodes/${sample!.id}/media-info`);
      if (!r.ok) throw new Error("media info");
      return r.json();
    },
    enabled: !!sample,
    staleTime: 5 * 60_000,
    retry: false,
  });
  const video = media?.streams.find((x) => x.streamType === "video");
  const audio = media?.streams.find((x) => x.streamType === "audio");
  const ch = channels(audio?.channels);
  const sound = [codecName(audio?.codec), ch === "stereo" || ch === "mono" ? td(ch) : ch].filter(Boolean).join("  ");
  const picture = [codecName(video?.codec), media?.container?.toUpperCase()].filter(Boolean).join("  ");

  const episodes = s.seasons.flatMap((x) => x.episodes);
  const sum = (of: (e: Episode) => number) => episodes.reduce((a, e) => a + of(e), 0);
  const minutes = Math.round(sum(lengthOf) / 60);
  const last = episodes.map((e) => e.airDate).filter(Boolean).sort().at(-1);
  const facts: [string, ReactNode][] = [
    [tg("originalTitle"), s.originalTitle && s.originalTitle !== s.title ? s.originalTitle : null],
    [t("firstAired"), longDate(s.premiereDate, locale)],
    [t("lastAired"), last && last !== s.premiereDate ? longDate(last, locale) : null],
    [tm("country"), s.country.join(", ")],
    [t("total"), minutes ? words.minutes(minutes) : null],
    [tm("fileSize"), fileSize(sum((e) => e.fileSize ?? 0))],
    [tm("dateAdded"), longDate(s.dateAdded, locale)],
  ];

  return (
    <Columns>
      {(video?.width || picture || sound) && (
        <Group title={td("picture")}>
          {!!video?.width && (
            <p className={styles.big}>
              {resolutionLabel(video.width, video.height)}
              {!!video.height && <small>{video.width} × {video.height}</small>}
            </p>
          )}
          {picture && <p>{picture}</p>}
          {sound && <p>{sound}</p>}
          <button type="button" className={cn(styles.quietLink, "focus-ring")} onClick={onMediaInfo}>{tm("mediaInfo")}</button>
        </Group>
      )}
      <Group title={td("file")}>
        <Pairs facts={facts} wide>
          <Links
            imdb={s.imdbId && `title/${s.imdbId}`} tmdb={s.tmdbId && `tv/${s.tmdbId}`}
            more={s.tvdbId && <SceneLink external href={`https://thetvdb.com/?tab=series&id=${encodeURIComponent(s.tvdbId)}`}>TVDB</SceneLink>}
          />
        </Pairs>
      </Group>
      <People all={s.allPeople} page={KINDS.tvPerson.page} />
      {s.studios.length > 0 && (
        <Group title={tm("studio")}>
          <div className={styles.names}>{s.studios.map((x) => <SceneLink key={x} href={filterHref(s, "studio", x)}>{x}</SceneLink>)}</div>
        </Group>
      )}
      {s.tags.length > 0 && (
        <Group title={tm("tags")}>
          <div className={styles.names} data-quiet>{s.tags.map((x, i) => <SceneLink key={`${x}${i}`} href={filterHref(s, "tags", x)}>{x}</SceneLink>)}</div>
        </Group>
      )}
    </Columns>
  );
}
