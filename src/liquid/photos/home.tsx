"use client";

import { useState, type RefObject } from "react";
import { useTranslations } from "next-intl";
import { Check, ChevronDown, Images, Plus, SquareCheckBig } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useIsAdmin } from "@/hooks/use-is-admin";
import { usePhotoLibraries } from "@/hooks/use-photo-libraries";
import { cn } from "@/lib/utils";
import Link from "next/link";
import { GlassButton, GlassPopover, GlassSegmented } from "../glass";
import { Albums } from "./albums";
import { AlbumName, useNotice } from "./dialogs";
import { useFormat } from "./format";
import { PhotoGrid, type GridHandle } from "./grid";
import type { Where } from "./photos-area";
import { SelectBar } from "./select-bar";
import type { Timeline } from "./timeline";
import type { PhotoItem, Scope } from "./types";
import { useSelection } from "./use-selection";
import styles from "./photos.module.css";

export interface PageProps {
  where: Where;
  scope: Scope;
  tl: Timeline | undefined;
  grid: RefObject<GridHandle | null>;
  /** The photo in the viewer. */
  away: number | null;
  active: boolean;
  onOpen: (i: number, item: PhotoItem) => void;
}

/** `/photos`: everything by month, or the albums. */
export function Home({ onGo, where, scope, tl, grid, away, active, onOpen }: PageProps & { onGo: (to: Partial<Where>) => void }) {
  const t = useTranslations("photos");
  const selection = useSelection(scope, tl);
  const [notice, say] = useNotice();
  const [naming, setNaming] = useState(false);
  const albums = where.tab === "albums";
  return (
    <>
      <div className={styles.header}>
        <GlassSegmented
          label={t("title")} value={where.tab} onChange={(tab) => {
            if (tab === where.tab) return;
            selection.stop();
            onGo({ tab });
          }} className={styles.tabs}
          items={[
            { value: "timeline", label: t("timelineTab") },
            { value: "albums", label: t("albumsTab") },
          ]}
        />
        <div className={styles.right}>
          <LibraryChoice value={where.libraryId} onPick={(libraryId) => onGo({ libraryId })} />
          {albums ? (
            <GlassButton icon={<Plus />} label={t("newAlbum")} onClick={() => setNaming(true)} />
          ) : (
            !!tl?.total && <GlassButton icon={<SquareCheckBig />} label={t("select")} active={selection.on || undefined} onClick={selection.on ? selection.stop : selection.start} />
          )}
        </div>
      </div>
      {albums ? (
        <Albums
          libraryId={where.libraryId} onOpen={(albumId) => onGo({ albumId, libraryId: null })}
          empty={
            <Empty title={t("noAlbums")} text={t("noAlbumsHint")}>
              <Button onClick={() => setNaming(true)}>
                <Plus />
                {t("newAlbum")}
              </Button>
            </Empty>
          }
        />
      ) : (
        <TimelinePage key={where.libraryId ?? "all"} tl={tl}>
          {(tl) => <PhotoGrid ref={grid} scope={scope} tl={tl} selection={selection} onOpen={onOpen} away={away} active={active} className={styles.timeline} />}
        </TimelinePage>
      )}
      {selection.on && <SelectBar selection={selection} scope={scope} say={say} />}
      {naming && <AlbumName libraryId={where.libraryId} onClose={() => setNaming(false)} />}
      {notice}
    </>
  );
}

/** The grid, or why there is none. */
function TimelinePage({ tl, children }: { tl: Timeline | undefined; children: (tl: Timeline) => React.ReactNode }) {
  const t = useTranslations("photos");
  const isAdmin = useIsAdmin();
  if (!tl) return <div className={styles.scroller} />;
  if (!tl.total)
    return (
      <Empty title={t("noPhotos")} text={t("noPhotosHint")}>
        {isAdmin && (
          <Button asChild>
            <Link href="/dashboard/libraries">{t("openLibraries")}</Link>
          </Button>
        )}
      </Empty>
    );
  return children(tl);
}

export function Empty({ title, text, children }: { title: string; text: string; children?: React.ReactNode }) {
  return (
    <div className={styles.empty}>
      <Images aria-hidden />
      <h1>{title}</h1>
      <p>{text}</p>
      {children}
    </div>
  );
}

/** Only where there is something to choose. */
function LibraryChoice({ value, onPick }: { value: string | null; onPick: (id: string | null) => void }) {
  const t = useTranslations("photos");
  const f = useFormat();
  const [open, setOpen] = useState(false);
  const libraries = usePhotoLibraries() as (ReturnType<typeof usePhotoLibraries>[number] & { movieCount?: number })[];
  if (libraries.length < 2) return null;
  const now = libraries.find((l) => l.id === value);
  const all = libraries.reduce((n, l) => n + (l.movieCount ?? 0), 0);
  return (
    <GlassPopover
      open={open} onOpenChange={setOpen} label={t("chooseLibrary")} className={styles.libraries}
      trigger={
        <GlassButton label={`${t("chooseLibrary")}: ${now?.name ?? t("allLibraries")}`} className={styles.library}>
          <span>{now?.name ?? t("allLibraries")}</span>
          <ChevronDown aria-hidden />
        </GlassButton>
      }
    >
      {[{ id: null, name: t("allLibraries"), movieCount: all }, ...libraries].map((l) => (
        <button
          key={l.id ?? "all"} type="button" aria-current={(now?.id ?? null) === l.id || undefined} className={cn("focus-ring", styles.choice)}
          onClick={() => {
            setOpen(false);
            onPick(l.id);
          }}
        >
          <span>{l.name}</span>
          {!!l.movieCount && <small>{f.number(l.movieCount)}</small>}
          <Check aria-hidden />
        </button>
      ))}
    </GlassPopover>
  );
}
