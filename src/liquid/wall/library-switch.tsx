"use client";

import { useState } from "react";
import { ChevronDown, ChevronLeft, Search } from "lucide-react";
import { resolveImageSrc } from "@/lib/image-utils";
import { GlassButton, GlassPopover } from "../glass";
import { parsePoster } from "../stage/type-poster";
import { boxSlots, BOX_RATIO } from "../stage/box";
import { DOMAINS } from "../domains";
import { useWallDomain, useWallWords } from "./domain";
import type { WallBox } from "./items";
import { EVERY } from "./query";
import type { Shelf } from "./use-shelf";

/** From this many libraries on, the panel can be searched. */
const MANY = 9;

/** The library a wall shows, as its title. Opens into the covers of all libraries. */
export function LibrarySwitch({ shelf: boxes, value, films, whole, open, onOpenChange, onPick, onBack }: {
  shelf: Shelf;
  value: string;
  /** A wall of films, not of people or favourites: say how many there are. */
  films: boolean;
  /** Nothing is searched or filtered out: the number fits what is on the wall. */
  whole: boolean;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onPick: (id: string) => void;
  /** Back to the shelf; null where there is no shelf to go back to. */
  onBack: (() => void) | null;
}) {
  const t = useWallWords();
  // on the walls of people and favourites the first one is a choice of libraries, not of films
  const shelf = films ? boxes : boxes.map((b) => (b.id === EVERY ? { ...b, name: t("allLibraries") } : b));
  const now = shelf.find((b) => b.id === value) ?? shelf[0];
  return (
    <>
      {onBack && <GlassButton layer="stage" group="scope" icon={<ChevronLeft />} label={t("allLibraries")} onClick={onBack} />}
      <GlassPopover
        layer="stage" align="start" label={t("library")} open={open} onOpenChange={onOpenChange} className="!max-h-[min(44rem,calc(100dvh-7rem))] p-0 max-sm:!max-h-[calc(100dvh-17.5rem)]"
        trigger={
          <GlassButton layer="stage" group="scope" label={`${t("library")}: ${now.name}`} className="min-w-0 max-w-full !px-[1.15rem]">
            <span className="flex min-w-0 items-center gap-2">
              <span className="truncate text-[1.06rem] font-semibold">{now.name}</span>
              {films && whole && <small className="text-[0.88rem] font-normal tabular-nums opacity-65">{now.count}</small>}
              <ChevronDown aria-hidden className={`h-4 w-4 flex-none opacity-75 transition-transform duration-150 ${open ? "rotate-180" : ""}`} />
            </span>
          </GlassButton>
        }
      >
        <Covers shelf={shelf} value={now.id} counts={films} onPick={onPick} />
      </GlassPopover>
    </>
  );
}

function Covers({ shelf, value, counts, onPick }: { shelf: Shelf; value: string; counts: boolean; onPick: (id: string) => void }) {
  const t = useWallWords();
  const [text, setText] = useState("");
  const needle = text.trim().toLowerCase();
  const shown = needle ? shelf.filter((b) => b.name.toLowerCase().includes(needle)) : shelf;
  const cols = Math.min(6, Math.max(3, Math.ceil(Math.sqrt(shelf.length * 1.6))));
  return (
    <div style={{ width: `min(${cols * 9.1 + 1.6}rem, calc(100vw - 1.5rem))` }} className="p-[0.8rem]">
      {shelf.length > MANY && (
        <label className="mb-2 flex h-9 items-center gap-2 rounded-full bg-black/25 px-3.5 text-[0.9rem]">
          <Search aria-hidden className="h-4 w-4 opacity-60" />
          <input
            value={text} onChange={(e) => setText(e.target.value)} autoFocus={matchMedia("(hover: hover)").matches} placeholder={t("findLibrary")} aria-label={t("findLibrary")}
            onKeyDown={(e) => e.key === "Enter" && !e.nativeEvent.isComposing && needle && shown[0] && onPick(shown[0].id)}
            className="w-full bg-transparent text-white outline-none placeholder:text-[#a4a4b6]"
          />
        </label>
      )}
      <ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(7.6rem,1fr))] gap-1 p-0">
        {shown.map((b) => (
          <li key={b.id}>
            <button
              type="button" aria-current={b.id === value || undefined} onClick={() => onPick(b.id)}
              className={`focus-ring group block w-full cursor-pointer rounded-[1rem] p-[0.6rem] text-left transition-colors ${b.id === value ? "bg-white/[0.13]" : "hover:bg-white/[0.08]"}`}
            >
              <Fan box={b} />
              <span className="mt-2 flex items-baseline gap-1.5 px-0.5 text-[0.88rem] leading-tight">
                <span className="min-w-0 flex-1 truncate font-medium text-white">{b.name}</span>
                {counts && <small className="text-[0.78rem] tabular-nums text-[#b9b9c9]">{b.count}</small>}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {!shown.length && <p className="py-6 text-center text-[0.9rem] text-[#b9b9c9]">{t("noLibrary")}</p>}
    </div>
  );
}

const UNIT = { x: 0, y: 0, w: 100, h: 100 * BOX_RATIO };

/** The posters of a box, small and in plain DOM. */
export function Fan({ box, width = 240 }: { box: WallBox; width?: number }) {
  const list = box.posters.slice(0, 3);
  const square = DOMAINS[useWallDomain().id].square;
  const slots = boxSlots(UNIT, list.length, 0);
  return (
    <span aria-hidden className="relative block w-full" style={{ aspectRatio: `1 / ${BOX_RATIO * 0.93}` }}>
      {!list.length && <span className="absolute inset-0 rounded-[0.7rem] bg-white/[0.06]" />}
      {list.map((p, i) => ({ p, i })).reverse().map(({ p, i }) => {
        const src = parsePoster(p);
        if (src.kind === "type") return null;
        const { rect, rot } = slots[i];
        const r = square ? { ...rect, x: rect.x - rect.h * 0.23, w: rect.h * 1.08 } : rect;
        return (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={p} src={resolveImageSrc(src.path, width)} alt="" loading="lazy" decoding="async" draggable={false}
            className={`absolute rounded-[0.4rem] object-cover shadow-[0_2px_10px_rgba(0,0,0,.55)] transition-transform duration-200 ${i ? "brightness-[.72] group-hover:brightness-90" : ""}`}
            style={{ left: `${r.x}%`, top: `${(r.y / UNIT.h) * 100}%`, width: `${r.w}%`, height: `${(r.h / UNIT.h) * 108}%`, rotate: `${rot}rad` }}
          />
        );
      })}
    </span>
  );
}
