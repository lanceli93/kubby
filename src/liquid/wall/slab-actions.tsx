"use client";

import { useLayoutEffect, useRef, useSyncExternalStore, type Ref } from "react";
import { useTranslations } from "next-intl";
import { CheckCircle, Heart, MoreHorizontal, Play, X } from "lucide-react";
import { getStage } from "../stage/liquid-stage";
import { wallOf } from "./domain";
import { isTitle, type WallEntry } from "./items";
import { TILES } from "./kinds";
import type { WallActions } from "./use-actions";

const none = () => null;
const subscribeHover = (cb: () => void) => getStage().subscribeHover(cb);
const getHover = () => getStage().getHover();

/**
 * The buttons on the glass slab. The engine moves the root element with the
 * slab and draws a raised glass bead under every button.
 */
export function SlabActions({ ref, entryAt, actions, onMenu, onPlay }: {
  ref: Ref<HTMLDivElement>;
  entryAt: (index: number) => WallEntry | null;
  actions: WallActions;
  onMenu: (index: number, x: number, y: number) => void;
  onPlay: (entry: WallEntry) => void;
}) {
  const hover = useSyncExternalStore(subscribeHover, getHover, none);
  const row = useRef<HTMLDivElement>(null);
  const t = useTranslations("movies");
  const tw = useTranslations("wall");
  const all = useTranslations();
  const entry = hover ? entryAt(hover.index) : null;
  const film = entry && isTitle(entry) ? entry.movie : null;
  const resume = entry?.section === "continue";
  const can = entry && TILES[entry.kind];
  const start = film?.fresh || !resume ? t("play") : tw("resume");
  const watching = entry && wallOf(entry.kind).watching;
  const leave = watching ? all(watching.leave.label) : "";
  const favorite = film ? !!film.isFavorite : !!entry && !isTitle(entry) && !!entry.person.isFavorite;

  useLayoutEffect(() => {
    const r = row.current;
    getStage().setSlabButtons(
      r ? [...r.children].map((c) => {
        const b = c as HTMLElement;
        return { x: r.offsetLeft + b.offsetLeft, y: r.offsetTop + b.offsetTop, w: b.offsetWidth, h: b.offsetHeight };
      }) : [],
    );
  }, [hover, resume, film, can]);

  const button = "pointer-events-auto grid h-[2.1rem] w-[2.1rem] cursor-pointer place-items-center rounded-full text-white/90 outline-none transition-colors hover:text-white focus-visible:outline-2 focus-visible:outline-[#a5b0ff] [&_svg]:h-[1.02rem] [&_svg]:w-[1.02rem]";
  return (
    <div ref={ref} data-slab className="pointer-events-none absolute left-0 top-0 z-10" style={{ opacity: 0, visibility: "hidden" }}>
      {entry && hover && (
        <div ref={row} role="group" aria-label={hover.item.title} className="pointer-events-auto absolute right-[0.55rem] top-[0.55rem] flex gap-[0.3rem]">
          {((resume && film) || can?.tracks) && (
            <button type="button" tabIndex={-1} className={button} aria-label={start} title={start} onClick={() => onPlay(entry)}>
              <Play className="fill-current" />
            </button>
          )}
          {!resume && can?.dimensions && (
            <button
              type="button" tabIndex={-1} className={button} aria-pressed={favorite}
              aria-label={favorite ? tw("unfavorite") : t("favorite")} title={favorite ? tw("unfavorite") : t("favorite")}
              onClick={() => actions.favorite(entry.kind, hover.item.id, !favorite)}
            >
              <Heart className={favorite ? "fill-red-400 text-red-400" : ""} />
            </button>
          )}
          {film && !resume && can?.watched && (
            <button
              type="button" tabIndex={-1} className={button} aria-pressed={!!film.isWatched}
              aria-label={film.isWatched ? tw("markUnwatched") : tw("markWatched")} title={film.isWatched ? tw("markUnwatched") : tw("markWatched")}
              onClick={() => actions.watched(film.id, !film.isWatched)}
            >
              <CheckCircle className={film.isWatched ? "text-green-400" : ""} />
            </button>
          )}
          {resume && film && (
            <button
              type="button" tabIndex={-1} className={button} aria-label={leave} title={leave}
              onClick={() => actions.dismiss(entry.kind, film.id)}
            >
              <X />
            </button>
          )}
          <button
            type="button" tabIndex={-1} className={button} aria-label={tw("more")} title={tw("more")}
            onClick={(e) => {
              const b = e.currentTarget.getBoundingClientRect();
              onMenu(hover.index, b.left, b.bottom);
            }}
          >
            <MoreHorizontal />
          </button>
        </div>
      )}
    </div>
  );
}
