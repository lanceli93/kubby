"use client";

import { useMemo, type MouseEvent, type ReactNode } from "react";
import { useIsMobile } from "@/hooks/use-mobile";
import { resolveImageSrc } from "@/lib/image-utils";
import { useStageSnapshot } from "@/liquid/stage/liquid-stage";
import { useSceneTile, useUnderSlab } from "@/liquid/stage/hooks";
import { parsePoster } from "@/liquid/stage/type-poster";
import type { StageItem } from "@/liquid/stage/types";
import { Strip, useStripHeight, type StripCell, type StripGrid } from "./strip";
import styles from "./scene.module.css";

export interface StripEntry {
  item: StageItem;
  /** Real link (middle click, new tab). Without it the tile is a button. */
  href?: string;
  /** Read out instead of the picture. */
  label: string;
  /** Up to two short lines under the picture. */
  caption?: [ReactNode, ReactNode?];
}

interface Props {
  entries: StripEntry[];
  /** Plain click or Enter; `el` is the tile, for stage.open(). */
  onOpen: (index: number, el: HTMLElement) => void;
  label: string;
  /** Width / height of the pictures. */
  aspect?: number;
  /** Columns on phones, where the strip becomes a grid that scrolls with the page. */
  columns?: number;
  /** Desktop: wrap into rows that scroll with the page. `cell` = width of a picture in rem. */
  wrap?: { cell: number; rows?: number };
  /** Rows on phones before "show all". */
  phoneRows?: number;
  className?: string;
}

const CAPTION = 2.5; // rem: two lines and the space above them

/** Posters or photos drawn by the stage, with DOM captions. */
export function PosterStrip({ entries, onOpen, label, aspect = 2 / 3, columns = 3, wrap, phoneRows, className }: Props) {
  const phone = useIsMobile();
  const band = useStripHeight();
  const foot = entries.some((e) => e.caption) ? CAPTION : 0;
  // Captions reach a little below the band; pictures without them fill it.
  const h = foot ? band - 0.5 : band;
  const items = useMemo(() => entries.map((e) => ({ key: e.item.key, width: h * aspect })), [entries, h, aspect]);
  const cell = wrap?.cell;
  const rows = phone ? phoneRows : wrap?.rows;
  const grid = useMemo<StripGrid | null>(() => {
    const height = (w: number) => w / aspect + foot;
    return phone ? { columns, height, rows } : cell ? { cell, height, rows, gap: 1 } : null;
  }, [phone, columns, cell, rows, aspect, foot]);
  return (
    <Strip
      items={items}
      label={label}
      height={h + foot}
      grid={grid}
      className={className}
      render={(i, cell) => <Tile entry={entries[i]} index={i} cell={cell} aspect={aspect} onOpen={onOpen} />}
    />
  );
}

function Tile({ entry, index, cell, aspect, onOpen }: { entry: StripEntry; index: number; cell: StripCell; aspect: number; onOpen: Props["onOpen"] }) {
  const { item, href, label, caption } = entry;
  const flat = useStageSnapshot().status === "unsupported";
  const ref = useSceneTile<HTMLAnchorElement & HTMLButtonElement>(item, { clip: cell.clip });
  const under = useUnderSlab<HTMLDivElement>();
  const click = (e: MouseEvent) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey || !ref.current) return;
    e.preventDefault();
    onOpen(index, ref.current);
  };
  const shared = { ...cell.focus, "aria-label": label, className: styles.tile, style: { aspectRatio: aspect }, onClick: click };
  const pic = flat && item.poster ? parsePoster(item.poster) : null;
  const face =
    flat &&
    (pic && pic.kind !== "type" ? (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={resolveImageSrc(pic.path, 320)} alt="" draggable={false} />
    ) : (
      <span>{item.title}</span>
    ));
  return (
    <>
      {href ? (
        <a ref={ref} href={href} draggable={false} {...shared}>{face}</a>
      ) : (
        <button ref={ref} type="button" {...shared}>{face}</button>
      )}
      {caption && (
        <div ref={under} aria-hidden className={styles.caption} onClick={click}>
          <span>{caption[0]}</span>
          <span>{caption[1]}</span>
        </div>
      )}
    </>
  );
}
