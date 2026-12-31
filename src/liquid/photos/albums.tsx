"use client";

import { useLayoutEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { Glass } from "../glass";
import { albumsQuery } from "./dialogs";
import { arrive, leavePlaces, rectOf } from "./flight";
import { thumbOf, type Album } from "./types";
import styles from "./photos.module.css";

const useIsoLayoutEffect = typeof window === "undefined" ? () => undefined : useLayoutEffect;

/** All albums as dark cases with photos standing in them. */
export function Albums({ libraryId, onOpen, empty }: { libraryId: string | null; onOpen: (id: string) => void; empty: React.ReactNode }) {
  const { data } = useQuery(albumsQuery(libraryId));
  if (data && !data.length) return empty;
  return (
    <div className={`lq-page ${styles.albums}`}>
      <ul>
        {data?.map((a) => (
          <li key={a.id}>
            <Case album={a} onOpen={onOpen} />
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Height of a case / its width; the same as a library on the film shelf. */
const TALL = 0.74;

/** Where up to three photos of any shape stand: the first in front, the others left and right behind it. In % of the case. */
function stand(ratios: number[]) {
  return ratios.map((r, i) => {
    const side = i === 0 ? 0 : i === 1 ? -1 : 1;
    const a = Math.min(2.4, Math.max(0.5, r));
    // As tall as fits. Beside others a wide one stays narrow enough to leave something of them to see.
    const h = Math.min(0.8, (ratios.length === 1 ? 0.88 : side ? 0.5 : 0.62) / a / TALL);
    const w = h * TALL * a;
    // The outer edges of the ones behind stay inside the case, also when they lean.
    const mid = 0.5 + side * Math.min(0.3, 0.45 - w / 2);
    const foot = side ? 0.86 : 0.9; // behind the frosted front
    return { left: (mid - w / 2) * 100, top: (foot - h) * 100, width: w * 100, height: h * 100, side };
  });
}

function Case({ album, onOpen }: { album: Album; onOpen: (id: string) => void }) {
  const t = useTranslations("photos");
  const root = useRef<HTMLAnchorElement>(null);
  const spots = stand(album.pictures.map((p) => (p.width && p.height ? p.width / p.height : 1)));
  // Back from the album: its photos return into the case.
  useIsoLayoutEffect(() => {
    const card = root.current;
    if (!card) return;
    // the card rises, not the photo: that one stays behind the frosted front
    for (const el of card.querySelectorAll<HTMLElement>("[data-id]")) arrive(el, album.id, el.dataset.id ?? "", card);
  }, [album.id]);
  return (
    <a
      ref={root} href={`/photos/album/${album.id}`} draggable={false} className={`focus-ring ${styles.case}`}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey) return;
        e.preventDefault();
        // They spread into the album's grid from where they stand.
        leavePlaces(album.id, new Map([...e.currentTarget.querySelectorAll<HTMLElement>("[data-id]")].map((el) => [el.dataset.id ?? "", rectOf(el)])));
        onOpen(album.id);
      }}
    >
      <span className={styles.back} />
      {album.pictures
        .map((p, i) => ({ p, s: spots[i] }))
        .reverse()
        .map(({ p, s }) => (
          <span key={p.id} data-id={p.id} data-side={s.side} className={styles.stand} style={{ left: `${s.left}%`, top: `${s.top}%`, width: `${s.width}%`, height: `${s.height}%` }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={thumbOf(p.id)} alt="" loading="lazy" decoding="async" draggable={false} />
          </span>
        ))}
      <Glass as="span" shape="panel" className={styles.front}>
        <strong>{album.name}</strong>
        <small>{t("photoCount", { count: album.itemCount })}</small>
      </Glass>
    </a>
  );
}
