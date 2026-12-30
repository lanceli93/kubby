"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { useAllScans } from "@/providers/scan-provider";
import { AlbumPage } from "./album-page";
import type { GridHandle } from "./grid";
import { Home } from "./home";
import { dropPhotos, findLoaded, locate, usePhotos, useTimeline } from "./timeline";
import type { PhotoItem, Scope } from "./types";
import { Viewer } from "./viewer";
import styles from "./photos.module.css";

// One component for all three addresses of the photos area, mounted in its
// layout: the grid stays where it is while a photo is open, which is what lets
// the photo grow out of its place and shrink back into it. Moving inside the
// area only rewrites the address (Next follows pushState / replaceState).

const VIEW = /^\/photos\/view\/([^/]+)$/;
const ALBUM = /^\/photos\/album\/([^/]+)$/;

export interface Where extends Scope {
  tab: "timeline" | "albums";
}

export function href({ albumId, libraryId, tab }: Where, photo?: string): string {
  const q = new URLSearchParams();
  if (photo && albumId) q.set("album", albumId);
  if (libraryId) q.set("libraryId", libraryId);
  if (!photo && !albumId && tab === "albums") q.set("view", "albums");
  const s = q.size ? `?${q}` : "";
  return (photo ? `/photos/view/${photo}` : albumId ? `/photos/album/${albumId}` : "/photos") + s;
}

const push = (url: string) => history.pushState(null, "", url);

interface Open {
  id: string;
  /** Position in the timeline; null until it is known. */
  index: number | null;
  closing: boolean;
  /** Not opened from the grid: appears instead of growing. */
  plain: boolean;
  /** Counts openings: a new one while another still closes starts afresh. */
  run: number;
}

export function PhotosArea() {
  const path = usePathname();
  const params = useSearchParams();
  const qc = useQueryClient();
  const grid = useRef<GridHandle>(null);
  const address = useRef({ timer: 0, opening: false }); // a change of the address still to come

  const where: Where = {
    albumId: ALBUM.exec(path)?.[1] ?? (VIEW.test(path) ? params.get("album") : null),
    libraryId: params.get("libraryId") ?? params.get("lib"), // `lib` in links from before
    tab: params.get("view") === "albums" ? "albums" : "timeline",
  };
  const scope: Scope = where.albumId ? { albumId: where.albumId, libraryId: null } : { albumId: null, libraryId: where.libraryId };
  const { data: tl } = useTimeline(scope);

  const [open, setOpen] = useState<Open | null>(() => {
    const id = VIEW.exec(path)?.[1];
    return id ? { id, index: null, closing: false, plain: true, run: 0 } : null;
  });

  // Back and forward. The rest of the address is Next's business.
  useEffect(() => {
    const a = address.current;
    const onPop = () => {
      clearTimeout(a.timer);
      a.opening = false;
      const id = VIEW.exec(location.pathname)?.[1];
      setOpen((o) => {
        if (!id) return o && { ...o, closing: true };
        if (o?.id === id) return { ...o, closing: false };
        return { id, index: null, closing: false, plain: false, run: (o?.run ?? 0) + 1 };
      });
    };
    addEventListener("popstate", onPop);
    return () => removeEventListener("popstate", onPop);
  }, []);

  // Where in the timeline is it? Known at once when its page is loaded.
  const id = open?.id;
  const found = open && tl && open.index === null ? findLoaded(qc, scope, tl, open.id) : -1;
  const index = open?.index ?? (found >= 0 ? found : null);
  const missing = !!id && !!tl && index === null;
  const leaveTo = href(where);
  useEffect(() => {
    if (!missing || !tl || !id) return;
    let alive = true;
    locate(qc, { albumId: where.albumId, libraryId: where.albumId ? null : where.libraryId }, tl, id)
      .catch(() => -1)
      .then((i) => {
        if (!alive) return;
        if (i >= 0) return setOpen((o) => (o?.id === id ? { ...o, index: i } : o));
        history.replaceState(null, "", leaveTo); // deleted, or not in this album
        setOpen(null);
      });
    return () => {
      alive = false;
    };
  }, [missing, tl, id, qc, where.albumId, where.libraryId, leaveTo]);

  const photo = usePhotos(scope, tl, Math.max(0, (index ?? 0) - 3), index === null || !tl ? 0 : Math.min(tl.total, index + 4));
  const item = index === null ? undefined : photo(index);

  // The timeline changed under an open photo (a scan): look it up again.
  if (open && open.index !== null && item && item.id !== open.id) setOpen({ ...open, index: null });

  // The grid follows, so that the photo has a place to go back to.
  const total = tl?.total ?? 0;
  useEffect(() => {
    if (index !== null) grid.current?.reveal(index);
  }, [index, total]);

  // The address follows a moment later: the shell hides its header as soon as
  // it changes, and while the photo is still growing that would show. Stepping
  // quickly also settles on one change; browsers refuse many in a row.
  const write = (id: string, opening: boolean, ms: number) => {
    const a = address.current;
    clearTimeout(a.timer);
    a.opening ||= opening;
    a.timer = window.setTimeout(() => {
      const url = href(where, id);
      if (a.opening) history.pushState({ kubbyPhoto: true }, "", url);
      else history.replaceState(history.state?.kubbyPhoto ? { kubbyPhoto: true } : null, "", url);
      a.opening = false;
    }, ms);
  };
  const show = (i: number, p: PhotoItem) => {
    setOpen((o) => ({ id: p.id, index: i, closing: false, plain: false, run: (o?.run ?? 0) + 1 }));
    write(p.id, true, 170);
  };
  const step = (i: number) => {
    const p = photo(i);
    if (!p) return;
    setOpen((o) => o && { ...o, id: p.id, index: i });
    write(p.id, false, 160);
  };
  const close = () => {
    const a = address.current;
    clearTimeout(a.timer);
    setOpen((o) => o && { ...o, closing: true });
    if (a.opening) a.opening = false; // never got as far as the history
    else if (history.state?.kubbyPhoto) history.back();
    else history.replaceState(null, "", href(where));
  };
  useEffect(() => {
    const a = address.current;
    return () => clearTimeout(a.timer);
  }, []);
  const gone = () => {
    if (index !== null) grid.current?.focus(index);
    setOpen((o) => (o?.closing ? null : o));
  };
  // First on to the next photo, then the deleted one leaves the grid unseen.
  const deleted = (id: string) => {
    if (index === null) return;
    const i = photo(index + 1) ? index + 1 : index - 1;
    if (i >= 0) step(i);
    else close();
    setTimeout(() => dropPhotos(qc, scope, new Set([id])), 340);
  };

  // New photos after a scan.
  const scans = [...useAllScans().values()].filter((s) => s.scanning).length;
  useEffect(() => {
    if (!scans) return;
    return () => void qc.invalidateQueries({ queryKey: ["photos"] });
  }, [scans, qc]);

  const view = { where, scope, tl, grid, away: open && index !== null ? index : null, active: !open || open.closing, onOpen: show };
  return (
    // data-domain-home: the domain switch waits for it (lib/view-transition.ts)
    <div data-domain-home="photos" className={styles.area}>
      {where.albumId ? (
        <AlbumPage key={where.albumId} {...view} albumId={where.albumId} />
      ) : (
        <Home {...view} onGo={(to) => push(href({ ...where, ...to }))} />
      )}
      {open &&
        (item && index !== null ? (
          <Viewer
            key={open.run} photo={photo} total={total} index={index} item={item} albumId={where.albumId} closing={open.closing} plain={open.plain}
            print={(i, ratio) => grid.current?.print(i, ratio) ?? null}
            onStep={step} onClose={close} onGone={gone} onDeleted={deleted}
          />
        ) : (
          !open.closing && (
            <div className={styles.viewer}>
              <div className={styles.shade} data-plain />
            </div>
          )
        ))}
    </div>
  );
}
