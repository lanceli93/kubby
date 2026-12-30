"use client";

import { useEffect, useRef } from "react";
import { useTranslations } from "next-intl";
import { ContinueWatchingCard } from "@/components/movie/continue-watching-card";
import { MovieCard } from "@/components/movie/movie-card";
import { PersonCard } from "@/components/people/person-card";
import { useWallWords } from "./domain";
import { isTitle } from "./items";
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

/** The wall without WebGL2: same data and controls, the classic cards in a plain grid. */
export function DomWall({ data, layout, actions, heading }: { data: WallData; layout: WallGeometry; actions: WallActions; heading?: string }) {
  const t = useWallWords();
  const tp = useTranslations("person");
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
  useEffect(() => {
    const el = end.current;
    if (!el || next >= data.lead + total) return;
    const io = new IntersectionObserver((e) => e[0].isIntersecting && data.request(next), { rootMargin: "800px" });
    io.observe(el);
    return () => io.disconnect();
  }, [data, next, total]);
  return (
    <div style={{ padding: `${layout.top}px ${layout.pad}px 6rem` }}>
      {heading && <h1 className="pb-4 text-[1.3rem] font-semibold">{heading}</h1>}
      {lead.length > 0 && (
        <div className="mb-6 flex gap-3 overflow-x-auto pb-2">
          {lead.map((e) => e && isTitle(e) && (
            <ContinueWatchingCard key={e.movie.id} {...e.movie} year={e.movie.year ?? undefined} onDismiss={() => actions.dismiss(e.movie.id)} />
          ))}
        </div>
      )}
      <div className="grid grid-cols-[repeat(auto-fill,minmax(6.5rem,1fr))] gap-x-3 gap-y-5 sm:grid-cols-[repeat(auto-fill,11.25rem)] sm:justify-center">
        {rows.map(({ entry: e }) =>
          isTitle(e) ? (
            e.section === "continue" ? (
              <ContinueWatchingCard key={e.movie.id} {...e.movie} year={e.movie.year ?? undefined} onDismiss={() => actions.dismiss(e.movie.id)} />
            ) : (
              <MovieCard
                key={e.movie.id} id={e.movie.id} title={e.movie.title} year={e.movie.year ?? undefined} posterPath={e.movie.posterPath} posterBlur={e.movie.posterBlur}
                rating={e.movie.communityRating} personalRating={e.movie.personalRating} videoWidth={e.movie.videoWidth} videoHeight={e.movie.videoHeight}
                isFavorite={!!e.movie.isFavorite} isWatched={!!e.movie.isWatched} responsive
                subtitle={e.movie.ageAtRelease != null ? tp("filmedAtAge", { age: e.movie.ageAtRelease }) : undefined}
                onToggleFavorite={() => actions.favorite(e.kind, e.movie.id, !e.movie.isFavorite)}
                onToggleWatched={() => actions.watched(e.movie.id, !e.movie.isWatched)}
                onDelete={(files) => actions.remove(e.kind, e.movie.id, files)}
              />
            )
          ) : (
            <PersonCard
              key={e.person.id} id={e.person.id} name={e.person.name} role={t("films", { count: e.person.movieCount })} photoPath={e.person.photoPath} photoBlur={e.person.photoBlur}
              personalRating={e.person.personalRating} isFavorite={e.person.isFavorite} size="movie"
              onToggleFavorite={() => actions.favorite(e.kind, e.person.id, !e.person.isFavorite)}
              onDelete={(files) => actions.remove(e.kind, e.person.id, files)}
            />
          ),
        )}
      </div>
      <div ref={end} className="h-px" />
    </div>
  );
}
