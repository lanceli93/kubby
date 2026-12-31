"use client";

import type { ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Play } from "lucide-react";
import { resolveImageSrc } from "@/lib/image-utils";
import { cn } from "@/lib/utils";
import { SceneLink } from "@/liquid/scene";
import { useUnderSlab } from "@/liquid/stage/hooks";
import { resolutionLabel } from "@/liquid/wall/items";
import { channels, clock, codecName, fileSize, longDate } from "./format";
import type { Movie } from "./types";
import styles from "./detail.module.css";

interface Props {
  movie: Movie;
  onDisc: (disc: number) => void;
  onMediaInfo: () => void;
}

const filter = (m: Movie, key: "tag" | "studio", value: string) => `/movies?${m.mediaLibraryId ? `libraryId=${m.mediaLibraryId}&` : ""}${key}=${encodeURIComponent(value)}`;

/** Everything else that is known about the film, in columns. */
export function Dossier({ movie: m, onDisc, onMediaInfo }: Props) {
  const t = useTranslations("detail");
  const tm = useTranslations("movies");
  const tg = useTranslations("metadata");
  const locale = useLocale();
  const ch = channels(m.audioChannels);
  const sound = ch === "stereo" || ch === "mono" ? t(ch) : ch;
  const several = m.discs.length > 1;

  const facts: [string, ReactNode][] = [
    [tg("originalTitle"), m.originalTitle && m.originalTitle !== m.title ? m.originalTitle : null],
    [tm("releaseDate"), longDate(m.premiereDate, locale)],
    [tm("country"), m.country],
    [tm("fileSize"), fileSize(m.fileSize)],
    [tm("dateAdded"), longDate(m.dateAdded, locale)],
  ];
  const video = [codecName(m.videoCodec), m.container?.toUpperCase()].filter(Boolean).join("  ");
  const audio = [codecName(m.audioCodec), sound].filter(Boolean).join("  ");

  return (
    <Columns>
      {several && (
        <Group title={tm("discs")}>
          <ul className={styles.discs}>
            {m.discs.map((d) => (
              <li key={d.id}>
                <button type="button" className="focus-ring" onClick={() => onDisc(d.discNumber)} aria-label={t("playDisc", { disc: d.label || `${tm("disc")} ${d.discNumber}` })}>
                  {d.posterPath && d.posterPath !== m.posterPath ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={resolveImageSrc(d.posterPath, 120)} alt="" />
                  ) : (
                    <i><Play /></i>
                  )}
                  <b>{d.label || `${tm("disc")} ${d.discNumber}`}</b>
                  <span>{[d.runtimeSeconds ? clock(d.runtimeSeconds) : null, resolutionLabel(d.videoWidth, d.videoHeight)].filter(Boolean).join("  ")}</span>
                </button>
              </li>
            ))}
          </ul>
        </Group>
      )}
      {(m.videoWidth || video || audio) && (
        <Group title={t("picture")}>
          {!!m.videoWidth && (
            <p className={styles.big}>
              {resolutionLabel(m.videoWidth, m.videoHeight)}
              {!!m.videoHeight && <small>{m.videoWidth} × {m.videoHeight}</small>}
            </p>
          )}
          {video && <p>{video}</p>}
          {audio && <p>{audio}</p>}
          <button type="button" className={cn(styles.quietLink, "focus-ring")} onClick={onMediaInfo}>{tm("mediaInfo")}</button>
        </Group>
      )}
      <Group title={t("file")}>
        <Pairs facts={facts}>
          <Links imdb={m.imdbId && `title/${m.imdbId}`} tmdb={m.tmdbId && `movie/${m.tmdbId}`} />
        </Pairs>
      </Group>
      <People all={m.allPeople} page="/people" />
      {m.studios.length > 0 && (
        <Group title={tm("studio")}>
          <div className={styles.names}>{m.studios.map((s) => <SceneLink key={s} href={filter(m, "studio", s)}>{s}</SceneLink>)}</div>
        </Group>
      )}
      {m.tags.length > 0 && (
        <Group title={tm("tags")}>
          <div className={styles.names} data-quiet>{m.tags.map((s, i) => <SceneLink key={`${s}${i}`} href={filter(m, "tag", s)}>{s}</SceneLink>)}</div>
        </Group>
      )}
    </Columns>
  );
}

// ── the same parts for films and shows

export function Columns({ children }: { children: ReactNode }) {
  const under = useUnderSlab<HTMLDivElement>();
  return (
    <div className={styles.dossier}>
      <div ref={under} className={styles.columns}>{children}</div>
    </div>
  );
}

export function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className={styles.group}>
      <h3>{title}</h3>
      {children}
    </section>
  );
}

/** Name and value; empty ones are left out. */
export function Pairs({ facts, wide, children }: { facts: [string, ReactNode][]; /** Room for longer names. */ wide?: boolean; children?: ReactNode }) {
  return (
    <dl className={styles.pairs} data-wide={wide || undefined}>
      {facts.filter(([, v]) => v).map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
      {children}
    </dl>
  );
}

/** Pages elsewhere, by the path below each site's address. */
export function Links({ imdb, tmdb, more }: { imdb?: string | null; tmdb?: string | null; more?: ReactNode }) {
  const tm = useTranslations("movies");
  if (!imdb && !tmdb && !more) return null;
  return (
    <div>
      <dt>{tm("links")}</dt>
      <dd className={styles.names} data-row>
        {imdb && <SceneLink external href={`https://www.imdb.com/${encodeURI(imdb)}/`}>IMDb</SceneLink>}
        {tmdb && <SceneLink external href={`https://www.themoviedb.org/${encodeURI(tmdb)}`}>TMDB</SceneLink>}
        {more}
      </dd>
    </div>
  );
}

/** Writers and producers; `page` is where people of this area live. */
export function People({ all, page }: { all: Movie["allPeople"]; page: string }) {
  const tm = useTranslations("movies");
  return (["writer", "producer"] as const).map((type) => {
    const of = all.filter((p) => p.type === type);
    return of.length > 0 && (
      <Group key={type} title={tm(type)}>
        <div className={styles.names}>{of.map((p) => <SceneLink key={p.id} href={`${page}/${p.id}`}>{p.name}</SceneLink>)}</div>
      </Group>
    );
  });
}
