"use client";

import { useEffect, useRef } from "react";
import { useTranslations } from "next-intl";
import { ContinueWatchingCard } from "@/components/movie/continue-watching-card";
import { MovieCard } from "@/components/movie/movie-card";
import { PersonCard } from "@/components/people/person-card";
import { AlbumCard } from "@/components/music/album-card";
import { ArtistCard } from "@/components/music/artist-card";
import { NextUpCard } from "@/components/tv/next-up-card";
import { ShowCard } from "@/components/tv/show-card";
import { KINDS } from "../domains";
import { useWallWords } from "./domain";
import { entryId, isTitle, type PersonEntry, type TitleEntry, type TitleKind, type WallEntry } from "./items";
import { TILES } from "./kinds";
import { Fan } from "./library-switch";
import type { Shelf } from "./use-shelf";
import type { WallData } from "./use-wall-data";
import type { WallActions } from "./use-actions";
import type { WallGeometry } from "./layout";

/** The home shelf without WebGL2. */
export function DomShelf({ shelf, data, layout, actions, onOpen }: { shelf: Shelf; data: WallData; layout: WallGeometry; actions: WallActions; onOpen: (index: number) => void }) {
  return (
    <>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] gap-5 sm:grid-cols-[repeat(auto-fill,minmax(15rem,1fr))]" style={{ padding: `${layout.top}px ${layout.pad}px 0` }}>
        {shelf.map((b, i) => (
          <button key={b.id} type="button" onClick={() => onOpen(i)} className="focus-ring group cursor-pointer rounded-[1.2rem] bg-white/[0.05] p-4 text-left hover:bg-white/[0.09]">
            <Fan box={b} width={360} />
            <span className="mt-3 flex items-baseline gap-2">
              <span className="min-w-0 flex-1 truncate text-[1.05rem] font-semibold text-white">{b.name}</span>
              <small className="tabular-nums text-[#b9b9c9]">{b.count}</small>
            </span>
          </button>
        ))}
      </div>
      {data.count > 0 && <DomWall data={data} layout={{ ...layout, top: 2.4 * 16 }} actions={actions} />}
    </>
  );
}

/** The classic cards of a kind of title: on the wall, and in the row of what is being watched. */
const CARDS: Record<TitleKind, { Poster: React.ComponentType<CardProps>; Watching: React.ComponentType<CardProps> }> = {
  movie: {
    Poster: ({ entry: { kind, movie: m }, actions }) => {
      const t = useTranslations("person");
      return (
        <MovieCard
          id={m.id} title={m.title} year={m.year ?? undefined} posterPath={m.posterPath} posterBlur={m.posterBlur}
          rating={m.communityRating} personalRating={m.personalRating} videoWidth={m.videoWidth} videoHeight={m.videoHeight}
          isFavorite={!!m.isFavorite} isWatched={!!m.isWatched} responsive
          subtitle={m.ageAtRelease != null ? t("filmedAtAge", { age: m.ageAtRelease }) : undefined}
          onToggleFavorite={() => actions.favorite(kind, m.id, !m.isFavorite)}
          onToggleWatched={() => actions.watched(m.id, !m.isWatched)}
          onDelete={(files) => actions.remove(kind, m.id, files)}
        />
      );
    },
    Watching: ({ entry: { kind, movie: m }, actions }) => <ContinueWatchingCard {...m} year={m.year ?? undefined} onDismiss={() => actions.dismiss(kind, m.id)} />,
  },
  show: {
    Poster: ({ entry: { movie: m } }) => {
      const t = useWallWords();
      return (
        <ShowCard
          id={m.id} title={m.title} year={m.year} posterPath={m.posterPath} posterBlur={m.posterBlur} personalRating={m.personalRating} responsive
          subtitle={m.episodeCount ? t("episodes", { count: m.episodeCount }) : undefined}
        />
      );
    },
    Watching: ({ entry: { movie: m } }) => m.episode && (
      <NextUpCard
        showTitle={m.title} episodeId={m.episode.id} seasonNumber={m.episode.season} episodeNumber={m.episode.number} episodeTitle={m.episode.title}
        stillPath={m.episode.still} showPosterPath={m.posterPath} progress={m.progress}
      />
    ),
  },
  album: {
    Poster: ({ entry: { movie: m } }) => <AlbumCard id={m.id} title={m.title} artistName={m.artist} coverPath={m.posterPath} coverBlur={m.posterBlur} year={m.year} responsive />,
    Watching: () => null,
  },
};

interface CardProps {
  entry: TitleEntry;
  actions: WallActions;
}

function Face({ entry: { kind, person: p }, actions }: { entry: PersonEntry; actions: WallActions }) {
  const t = useWallWords();
  if (kind === "artist") return <ArtistCard id={p.id} name={p.name} imagePath={p.photoPath} imageBlur={p.photoBlur} albumCount={p.albumCount} responsive />;
  return (
    <PersonCard
      id={p.id} name={p.name} role={t("films", { count: p.showCount ?? p.movieCount })} photoPath={p.photoPath} photoBlur={p.photoBlur}
      personalRating={p.personalRating} isFavorite={p.isFavorite} size="movie" hrefBase={KINDS[kind].page} readonly={!TILES[kind].Editor}
      onToggleFavorite={() => actions.favorite(kind, p.id, !p.isFavorite)}
      onDelete={(files) => actions.remove(kind, p.id, files)}
    />
  );
}

function Card({ entry, actions }: { entry: WallEntry; actions: WallActions }) {
  if (!isTitle(entry)) return <Face entry={entry} actions={actions} />;
  const { Poster, Watching } = CARDS[entry.kind];
  return entry.section === "continue" ? <Watching entry={entry} actions={actions} /> : <Poster entry={entry} actions={actions} />;
}

/** The wall without WebGL2: same data and controls, the classic cards in a plain grid. */
export function DomWall({ data, layout, actions, heading }: { data: WallData; layout: WallGeometry; actions: WallActions; heading?: string }) {
  const end = useRef<HTMLDivElement>(null);
  const total = data.count + data.second;
  // walk the list until the first gap; the sentinel asks for the page after it
  const lead = data.shelf ? [] : Array.from({ length: data.lead }, (_, i) => data.entry(i));
  const rows: { index: number; entry: NonNullable<ReturnType<WallData["entry"]>> }[] = [];
  for (let i = data.lead; i < data.lead + total; i++) {
    const entry = data.entry(i);
    if (!entry) break;
    rows.push({ index: i, entry });
  }
  const next = data.lead + rows.length;
  // landscape cards don't fit the columns of the posters: they get a row above them
  const watching = [...lead, ...rows.map((r) => r.entry)].filter((e) => e?.section === "continue");
  useEffect(() => {
    const el = end.current;
    if (!el || next >= data.lead + total) return;
    const io = new IntersectionObserver((e) => e[0].isIntersecting && data.request(next), { rootMargin: "800px" });
    io.observe(el);
    return () => io.disconnect();
  }, [data, next, total]);
  return (
    <div style={{ padding: `${layout.top}px ${layout.pad}px calc(6rem + var(--np-space))` }}>
      {heading && <h1 className="pb-4 text-[1.3rem] font-semibold">{heading}</h1>}
      {watching.length > 0 && (
        <div className={`mb-6 flex gap-3 pb-2 ${data.key === "continue" ? "flex-wrap" : "overflow-x-auto"}`}>
          {watching.map((e) => e && <Card key={entryId(e)} entry={e} actions={actions} />)}
        </div>
      )}
      <div className="grid grid-cols-[repeat(auto-fill,minmax(6.5rem,1fr))] gap-x-3 gap-y-5 sm:grid-cols-[repeat(auto-fill,11.25rem)] sm:justify-center">
        {rows.map(({ entry }) => entry.section === "grid" && <Card key={entryId(entry)} entry={entry} actions={actions} />)}
      </div>
      <div ref={end} className="h-px" />
    </div>
  );
}
