"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQueries, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useErrorToast } from "@/components/shared/use-error-toast";
import { musicPlayer } from "@/providers/music-player-provider";
import { overlayOpen } from "../scene";
import type { WallTabProps } from "../wall/domain";
import { libraryOf, type WallQuery } from "../wall/query";
import { getJson, listen, toQueue, useTrackFavorite } from "./data";
import { TrackList, type TrackListHandle } from "./track-list";
import { TrackMenu, type TrackRequest } from "./track-menu";
import type { Page, Track } from "./types";
import styles from "./music.module.css";

const PAGE = 100;
/** Pages taken along when a song is started, one before it and nine from it on: a day of music, not the whole library. */
const BEFORE = 1, AFTER = 9;

const pageOf = (q: WallQuery, n: number) => {
  const p = new URLSearchParams({ sort: q.songSort, sortOrder: q.songOrder, limit: String(PAGE), offset: String(n * PAGE) });
  if (libraryOf(q)) p.set("libraryId", libraryOf(q));
  if (q.search) p.set("search", q.search);
  const url = `/api/music/songs?${p}`;
  return { queryKey: ["music-songs", "wall", url], queryFn: () => getJson<Page<Track>>(url) };
};

/** The third view of the wall: every song, in rows. */
export function Songs({ query: q, top, Notice }: WallTabProps) {
  const t = useTranslations("musicPages");
  const tm = useTranslations("music");
  const client = useQueryClient();
  const { showError, errorToast } = useErrorToast();
  const favorite = useTrackFavorite(useCallback(() => showError(tm("saveFailed")), [showError, tm]));
  const [menu, setMenu] = useState<TrackRequest | null>(null);
  const list = useRef<TrackListHandle>(null);
  const scroller = useRef<HTMLDivElement>(null);

  // ── sparse pages, fetched where one is looking
  const key = pageOf(q, 0).queryKey[2];
  const [wanted, setWanted] = useState({ key, pages: [0] });
  const pages = wanted.key === key ? wanted.pages : [0];
  const results = useQueries({ queries: pages.map((n) => pageOf(q, n)) });
  const first = results[pages.indexOf(0)];
  // while the next list is on its way the last one stays
  const [shown, setShown] = useState({ q, count: -1 });
  const total = first?.data?.totalCount;
  if (total !== undefined && (shown.q !== q || shown.count !== total)) setShown({ q, count: total });
  const { q: now, count } = shown;
  const loaded = new Map(now === q ? pages.map((n, k) => [n, results[k].data]) : []);
  const page = (n: number) => loaded.get(n) ?? client.getQueryData<Page<Track>>(pageOf(now, n).queryKey);
  const at = (i: number) => page(Math.floor(i / PAGE))?.items[i % PAGE] ?? null;

  const onRange = useCallback(
    (from: number, to: number) => {
      const a = Math.floor(from / PAGE);
      const b = Math.floor(Math.max(to - 1, 0) / PAGE);
      setWanted((w) => {
        const next = [...new Set([0, ...Array.from({ length: b - a + 1 }, (_, k) => a + k)])];
        return w.key === key && next.length === w.pages.length && next.every((n) => w.pages.includes(n)) ? w : { key, pages: next };
      });
    },
    [key],
  );
  useEffect(() => {
    if (scroller.current) scroller.current.scrollTop = 0;
  }, [key]);

  const play = async (i: number, again = false) => {
    const s = musicPlayer.state();
    if (!again && s.queue[s.index]?.id === at(i)?.id) return musicPlayer.toggle();
    const here = Math.floor(i / PAGE);
    const from = Math.max(0, here - BEFORE);
    const to = Math.min(Math.ceil(count / PAGE), here + AFTER);
    const need = Array.from({ length: to - from }, (_, k) => pageOf(now, from + k));
    try {
      const have = need.map((p) => client.getQueryData<Page<Track>>(p.queryKey));
      const got = have.every(Boolean) ? have : await Promise.all(need.map((p) => client.fetchQuery({ ...p, staleTime: 60_000 })));
      listen(toQueue(got.flatMap((p) => p!.items)), i - from * PAGE);
    } catch {
      showError(t("noSound"));
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || overlayOpen()) return;
      const el = e.target as HTMLElement;
      if (el.closest?.("textarea, select, [contenteditable=true]") || (el.closest?.("input") && e.key === "ArrowUp")) return;
      e.preventDefault();
      list.current?.focus();
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, []);

  const css = useMemo(() => ({ "--top": `${top}px` }) as React.CSSProperties, [top]);
  if (first?.isError && count < 0) return <Notice title={t("failed")} action={t("retry")} onAction={() => void first.refetch()} />;
  if (count === 0) return <Notice title={t(q.search ? "noMatchSongs" : "noSongs")} />;
  return (
    <div ref={scroller} data-list-scroll className={styles.songs} style={css}>
      {count > 0 && (
        <>
          <p className={styles.count} aria-live="polite">{t("songs", { count })}</p>
          <TrackList ref={list} label={tm("songs")} count={count} at={at} onRange={onRange} look="songs" onPlay={(i) => void play(i)} onFavorite={favorite} onMenu={(track, x, y) => setMenu({ track, x, y })} />
        </>
      )}
      <TrackMenu
        links request={menu} onClose={() => setMenu(null)} onFavorite={favorite} onError={showError}
        onPlay={(track) => {
          for (let i = 0; i < count; i++) if (at(i)?.id === track.id) return void play(i, true);
        }}
      />
      {errorToast}
    </div>
  );
}
