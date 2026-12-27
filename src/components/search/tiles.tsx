"use client";

import { useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { MoreHorizontal, Play } from "lucide-react";
import { resolveImageSrc } from "@/lib/image-utils";
import { useUserPreferences } from "@/hooks/use-user-preferences";
import { resolutionLabel, type WallEntry } from "@/liquid/wall/items";
import type { MovieHit, PersonHit } from "./types";

/** Asks for the item menu (right click or the "more" button). */
export type OpenMenu = (entry: WallEntry, x: number, y: number) => void;

const movieEntry = (movie: MovieHit): WallEntry => ({ kind: "movie", section: "grid", movie });
const personEntry = (p: PersonHit): WallEntry => ({
  kind: "person",
  section: "grid",
  person: { ...p, movieCount: p.movieCount ?? 0 },
});

function Picture({ path, blur, title }: { path?: string | null; blur?: string | null; title: string }) {
  const [failed, setFailed] = useState(false);
  if (!path || failed) return <span className="sr-noimg">{title}</span>;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={resolveImageSrc(path, 360)}
      alt=""
      loading="lazy"
      decoding="async"
      draggable={false}
      onError={() => setFailed(true)}
      style={blur ? { backgroundImage: `url("${blur}")` } : undefined}
    />
  );
}

function MoreButton({ entry, onMenu }: { entry: WallEntry; onMenu: OpenMenu }) {
  const t = useTranslations("movies");
  return (
    <button
      type="button"
      tabIndex={-1}
      aria-label={t("moreOptions")}
      className="sr-more"
      onClick={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        onMenu(entry, r.left, r.bottom);
      }}
    >
      <MoreHorizontal />
    </button>
  );
}

const menuOnRightClick = (entry: WallEntry, onMenu: OpenMenu) => (e: React.MouseEvent) => {
  e.preventDefault();
  onMenu(entry, e.clientX, e.clientY);
};

export function MovieTile({ movie, onMenu }: { movie: MovieHit; onMenu: OpenMenu }) {
  const t = useTranslations("movies");
  const { data: prefs } = useUserPreferences();
  const showRating = prefs?.showMovieRatingBadge !== false;
  const mine = movie.personalRating && movie.personalRating > 0 ? movie.personalRating : null;
  const theirs = movie.communityRating && movie.communityRating > 0 ? movie.communityRating : null;
  const res = prefs?.showResolutionBadge !== false ? resolutionLabel(movie.videoWidth, movie.videoHeight) : null;
  const entry = movieEntry(movie);
  return (
    <div className="sr-tile" onContextMenu={menuOnRightClick(entry, onMenu)}>
      <Link href={`/movies/${movie.id}`} data-hit className="sr-tile-link focus-ring" title={movie.title}>
        <span className="sr-poster" data-gold={(mine != null && mine >= 9 && prefs?.showTierEffects !== false) || undefined}>
          <Picture path={movie.posterPath} blur={movie.posterBlur} title={movie.title} />
        </span>
        <span className="sr-name">{movie.title}</span>
        <span className="sr-facts">
          {movie.year && <span>{movie.year}</span>}
          {showRating && (mine ?? theirs) != null && <span data-mine={mine != null || undefined}>★ {(mine ?? theirs)!.toFixed(1)}</span>}
          {res && <span>{res}</span>}
        </span>
      </Link>
      <Link href={`/movies/${movie.id}/play`} tabIndex={-1} aria-label={t("play")} title={t("play")} className="sr-play">
        <Play />
      </Link>
      <MoreButton entry={entry} onMenu={onMenu} />
    </div>
  );
}

/** Portrait tile; `row` is the compact line used in the side column. */
export function PersonTile({ person, row, onMenu }: { person: PersonHit; row?: boolean; onMenu: OpenMenu }) {
  const t = useTranslations("search");
  const { data: prefs } = useUserPreferences();
  const mine = prefs?.showPersonRatingBadge !== false && person.personalRating && person.personalRating > 0 ? person.personalRating : null;
  const entry = personEntry(person);
  return (
    <div className={row ? "sr-tile sr-person-row" : "sr-tile"} onContextMenu={menuOnRightClick(entry, onMenu)}>
      <Link href={`/people/${person.id}`} data-hit className="sr-tile-link focus-ring" title={person.name}>
        <span className="sr-poster" data-gold={(mine != null && mine >= 9 && prefs?.showTierEffects !== false) || undefined}>
          <Picture path={person.photoPath} blur={person.photoBlur} title={row ? (person.name[0] ?? "") : person.name} />
        </span>
        <span className="sr-person-text">
          <span className="sr-name">{person.name}</span>
          <span className="sr-facts">
            {person.movieCount != null && <span>{t("moviesInGenre", { count: person.movieCount })}</span>}
            {mine != null && <span data-mine>★ {mine.toFixed(1)}</span>}
          </span>
        </span>
      </Link>
      <MoreButton entry={entry} onMenu={onMenu} />
    </div>
  );
}

/** Picture + name with nothing to edit: TV shows and TV cast. */
export function PlainTile({ href, title, sub, path, blur }: { href: string; title: string; sub?: string; path?: string | null; blur?: string | null }) {
  return (
    <div className="sr-tile">
      <Link href={href} data-hit className="sr-tile-link focus-ring" title={title}>
        <span className="sr-poster">
          <Picture path={path} blur={blur} title={title} />
        </span>
        <span className="sr-name">{title}</span>
        {sub && (
          <span className="sr-facts">
            <span>{sub}</span>
          </span>
        )}
      </Link>
    </div>
  );
}
