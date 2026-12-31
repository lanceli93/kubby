"use client";

import { useCallback, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { BookmarkPlus, CheckCircle2, ChevronDown, Ellipsis, Expand, Heart, ImageIcon, Info, Pencil, Trash2 } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { GlassToast } from "@/components/ui/glass-toast";
import { fetchOk, useErrorToast } from "@/components/shared/use-error-toast";
import { useIsAdmin } from "@/hooks/use-is-admin";
import { useIsMobile } from "@/hooks/use-mobile";
import { useUserPreferences } from "@/hooks/use-user-preferences";
import {
  PosterStrip, SceneFacts, SceneFrame, SceneLead, SceneRating, SceneText, SceneTitle, SceneTool, SceneTools, type StripEntry,
} from "@/liquid/scene";
import { getStage, sceneOf, useLiquidStage, useStageScene } from "@/liquid/stage/liquid-stage";
import { ItemMenu, type MenuRequest } from "@/liquid/wall/item-menu";
import { useWallActions } from "@/liquid/wall/use-actions";
import { BookmarkEditor } from "./bookmark-editor";
import { useBookmarkLook } from "./bookmark-look";
import { BookmarkStrip } from "./bookmark-strip";
import { Credits, Genres, Role, Score, Why } from "./credits";
import { Dossier } from "./dossier";
import { clock } from "./format";
import { makeLanes } from "./lanes";
import { Edges, PlayCluster, useScrolledAway } from "./play-cluster";
import { Section } from "./section";
import { useStageItems } from "./stage-items";
import { Timeline } from "./timeline";
import type { Bookmark, Movie } from "./types";
import { filmBookmarks, useBookmarks } from "./use-bookmarks";
import { useMovie } from "./use-movie";
import { useNeighbours } from "./use-neighbours";
import { goToSection, useBare, useBelow, usePageKeys } from "./use-page";
import { bookmarkAt, playHref, usePlay } from "./use-play";
import { useRelated } from "./use-related";
import { patchUserData, usePrefetch } from "./use-title";
import styles from "./detail.module.css";

// Opened rarely, loaded on first use.
const MovieMetadataEditor = dynamic(() => import("@/components/movie/movie-metadata-editor").then((m) => m.MovieMetadataEditor), { ssr: false });
const MediaInfoDialog = dynamic(() => import("@/components/movie/media-info-dialog").then((m) => m.MediaInfoDialog), { ssr: false });
const ImageEditorDialog = dynamic(() => import("@/components/shared/image-editor-dialog").then((m) => m.ImageEditorDialog), { ssr: false });
const StarRatingDialog = dynamic(() => import("@/components/movie/star-rating-dialog").then((m) => m.StarRatingDialog), { ssr: false });
const FrameScrubber = dynamic(() => import("@/components/movie/frame-scrubber").then((m) => m.FrameScrubber), { ssr: false });
const DeleteFilm = dynamic(() => import("./delete-film").then((m) => m.DeleteFilm), { ssr: false });

type Panel = "metadata" | "images" | "info" | "rating" | "delete" | "grab";

export function MovieDetail({ id }: { id: string }) {
  const t = useTranslations("detail");
  const tm = useTranslations("movies");
  const tg = useTranslations("metadata");
  const state = useMovie(id);
  const { data: movie, partial } = state;
  const router = useRouter();
  const client = useQueryClient();
  const isAdmin = useIsAdmin();
  const phone = useIsMobile();
  const { data: prefs } = useUserPreferences();
  const { showError, errorToast } = useErrorToast();
  const actions = useWallActions();
  const items = useStageItems();
  const { look, custom } = useBookmarkLook();
  const source = useMemo(() => filmBookmarks(id), [id]);
  const marks = useBookmarks(source, showError);
  const play = usePlay(movie);
  const [host, setHost] = useState<HTMLElement | null>(null);

  const [panel, setPanel] = useState<Panel | null>(null);
  const [editing, setEditing] = useState<Bookmark | null>(null);
  const [menu, setMenu] = useState<MenuRequest | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  const [reveal, setReveal] = useState<{ key: string; n: number } | null>(null);
  // the dock goes as one piece before it reaches the header
  const [dock, dockAway] = useScrolledAway<HTMLDivElement>(104);

  // ── the picture behind
  const fx = prefs?.showTierEffects !== false;
  const mine = movie?.userData?.personalRating || null;
  const film = useMemo(() => (movie ? items.film({ ...movie, personalRating: mine }) : null), [movie, mine, items]);
  const known = film && movie?.fanartPath !== undefined; // some lists leave the still out
  useStageScene(known ? { ...sceneOf(film), scrim: phone ? "bottom" : "left" } : null);
  const stage = useLiquidStage();
  const flat = stage.status === "unsupported";
  const below = useBelow(id);
  const { step, prev, next } = useNeighbours("movie", movie, fx);
  usePrefetch("movie", [prev?.id, next?.id]);
  const related = useRelated("movie", movie, !partial);
  const bare = useBare(step);

  // ── below the first screen: only what there is something in
  const parts = useMemo(() => {
    if (!movie) return [];
    const n = marks.bookmarks.length;
    return [
      ...(n ? [{ id: "bookmarks" as const, label: tm("bookmarks"), count: n }] : []),
      ...(movie.cast.length ? [{ id: "cast" as const, label: tm("cast"), count: movie.cast.length }] : []),
      ...(related.data?.length ? [{ id: "related" as const, label: t("related"), count: 0 }] : []),
      ...(partial ? [] : [{ id: "dossier" as const, label: t("dossier"), count: 0 }]),
    ];
  }, [movie, marks.bookmarks.length, related.data, partial, t, tm]);

  // ── the tube
  const several = (movie?.discs.length ?? 0) > 1;
  const discName = useCallback((n: number) => movie?.discs.find((d) => d.discNumber === n)?.label || `${tm("disc")} ${n}`, [movie, tm]);
  const lanes = useMemo(() => (movie && !partial ? makeLanes(movie, marks.bookmarks, discName) : []), [movie, partial, marks.bookmarks, discName]);
  const resume = useMemo(() => {
    const u = movie?.userData;
    if (!u || partial) return null;
    const disc = several ? (u.currentDisc ?? 1) : 1;
    if (!(u.playbackPositionSeconds > 0) && disc <= 1) return null;
    return { disc, seconds: u.playbackPositionSeconds, label: several ? discName(disc) : null };
  }, [movie, partial, several, discName]);
  const at = resume ? { disc: resume.disc, t: resume.seconds } : { disc: 1, t: 0 };
  usePageKeys(host, step, () => play.play(at));
  const position = resume ? (lanes.find((l) => l.disc === resume.disc)?.start ?? 0) + resume.seconds : null;

  // ── pictures of the sections
  const castEntries = useMemo<StripEntry[]>(
    () => (movie?.cast ?? []).map((c) => ({
      item: items.person(c), href: `/people/${c.id}`, label: [c.name, c.role].filter(Boolean).join(", "), caption: [c.name, <Role key="p" role={c.role} age={c.ageAtRelease} />],
    })),
    [movie?.cast, items],
  );
  const relatedEntries = useMemo<StripEntry[]>(
    () => (related.data ?? []).map(({ film: f, why }) => ({
      item: items.film(f), href: `/movies/${f.id}`, label: f.year ? `${f.title} (${f.year})` : f.title, caption: [f.title, <Why key="w" why={why} year={f.year} />],
    })),
    [related.data, items],
  );

  // ── writes
  const toggle = (what: "isFavorite" | "isPlayed") => {
    if (!movie) return;
    const on = !movie.userData?.[what];
    patchUserData(client, "movie", id, what === "isPlayed" ? { isPlayed: on, playbackPositionSeconds: 0, currentDisc: 1 } : { isFavorite: on });
    if (what === "isFavorite") actions.favorite("movie", id, on);
    else actions.watched(id, on);
  };
  const remove = useMutation({
    mutationFn: (files: boolean) => fetchOk(`/api/movies/${id}${files ? "?deleteFiles=true" : ""}`, { method: "DELETE" }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ["movies"] });
      router.replace(movie?.mediaLibraryId ? `/movies?libraryId=${movie.mediaLibraryId}` : "/movies");
    },
    onError: () => showError(tg("deleteFailed")),
  });
  // the menus on cast and related films change things this page shows
  const menuActions = useMemo<typeof actions>(() => {
    const after = () => setTimeout(() => void client.invalidateQueries({ queryKey: ["movie", id] }), 400);
    return {
      ...actions,
      favorite: (k, i, on) => { actions.favorite(k, i, on); after(); },
      rate: (k, i, r, d) => { actions.rate(k, i, r, d); after(); },
      remove: (k, i, f) => { actions.remove(k, i, f); after(); },
    };
  }, [actions, client, id]);

  if (state.failed && !movie)
    return (
      <div className={styles.missing}>
        <h1>{state.missing ? t("notFound") : t("failed")}</h1>
        {state.missing ? <Link href="/" className="focus-ring">{t("toLibrary")}</Link> : <button type="button" className="focus-ring" onClick={state.retry}>{t("retry")}</button>}
      </div>
    );

  const text = movie && (
    <>
      {movie.tagline && <p className={styles.tagline}>{movie.tagline}</p>}
      {movie.overview && <SceneText>{movie.overview}</SceneText>}
      <Credits title={movie} kind="person" partial={partial} />
    </>
  );
  const player = play.choice.current;
  const from = resume && t("resumeFrom", { time: `${resume.label ? `${resume.label} ` : ""}${clock(resume.seconds)}` });
  const controls = (
    <PlayCluster
      choice={play.choice} onNotSaved={play.notSaved} label={player !== "web" ? tm("playExternal", { player }) : (from ?? tm("play"))} onPlay={(p) => play.play(at, p)}
      prev={prev?.title ?? null} next={next?.title ?? null} onStep={step}
      line={from && (
        <p className={styles.resume}>
          <span>{from}</span>
          <button type="button" className="focus-ring" onClick={() => play.play({ disc: 1, t: 0 })}>{t("fromStart")}</button>
        </p>
      )}
    />
  );
  // an empty tube says nothing: it comes with the first bookmark or a resume point
  const timeline = lanes.length > 0 && (marks.bookmarks.length > 0 || position != null) && (
    <Timeline
      host={host} lanes={lanes} bookmarks={marks.bookmarks} loaded={marks.loaded} position={position} look={look} held={panel === "grab"} picked={picked} hovered={hovered} away={!phone && dockAway} flat={flat}
      play={play.play} onEdit={setEditing} onRemove={marks.remove}
      onReveal={(b) => {
        setReveal((r) => ({ key: b, n: (r?.n ?? 0) + 1 }));
      }}
    />
  );
  const contextMenu = (list: "cast" | "related") => (e: React.MouseEvent) => {
    const i = Number((e.target as HTMLElement).closest("[role=listitem]")?.querySelector<HTMLElement>("[data-tile]")?.dataset.tile ?? -1);
    if (i < 0 || !movie) return;
    e.preventDefault();
    const at = { x: e.clientX, y: e.clientY };
    if (list === "related") setMenu({ entry: { kind: "movie", section: "grid", movie: related.data![i].film }, ...at });
    else setMenu({ entry: { kind: "person", section: "grid", person: { ...movie.cast[i], type: "actor", isFavorite: !!movie.cast[i].isFavorite, movieCount: 0 } }, ...at });
  };

  return (
    <div ref={setHost} className={styles.page}>
      <SceneFrame scroll bare={bare.bare} onBareEnd={bare.end} fallback={movie?.fanartPath} id={id} ready={!!movie && !play.leaving}>
        {movie && (
          <>
            <div className={styles.first}>
              <SceneLead className={styles.lead}>
                <SceneTitle rating={fx ? mine : null} id={id}>{movie.title}</SceneTitle>
                <Facts movie={movie} />
                <SceneTools>
                  <SceneRating value={mine} onClick={() => setPanel("rating")} />
                  <SceneTool
                    icon={<Heart className={movie.userData?.isFavorite ? "fill-current" : ""} />} label={tm("favorite")} active={!!movie.userData?.isFavorite}
                    className={movie.userData?.isFavorite ? styles.loved : undefined} onClick={() => toggle("isFavorite")}
                  />
                  <SceneTool
                    icon={<CheckCircle2 />} label={tm("watched")} active={!!movie.userData?.isPlayed}
                    className={movie.userData?.isPlayed ? styles.seen : undefined} onClick={() => toggle("isPlayed")}
                  />
                  {movie.fanartPath && <SceneTool icon={<Expand />} label={tm("viewFanart")} onClick={bare.show} />}
                  {!!(movie.runtimeSeconds || movie.runtimeMinutes) && !partial && (
                    <SceneTool icon={<BookmarkPlus />} label={tm("addBookmark")} onClick={() => setPanel("grab")} />
                  )}
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <SceneTool icon={<Ellipsis />} label={tm("moreOptions")} />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="start" className="w-52">
                      {isAdmin && (
                        <>
                          <DropdownMenuItem onClick={() => setPanel("metadata")}><Pencil className="h-4 w-4" />{tm("editMetadata")}</DropdownMenuItem>
                          <DropdownMenuItem onClick={() => setPanel("images")}><ImageIcon className="h-4 w-4" />{tg("editImages")}</DropdownMenuItem>
                        </>
                      )}
                      <DropdownMenuItem onClick={() => setPanel("info")}><Info className="h-4 w-4" />{tm("mediaInfo")}</DropdownMenuItem>
                      {isAdmin && (
                        <>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem variant="destructive" onClick={() => setPanel("delete")}><Trash2 className="h-4 w-4" />{tm("deleteMovie")}</DropdownMenuItem>
                        </>
                      )}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </SceneTools>
                {!phone && text}
              </SceneLead>
              <div ref={dock} className={styles.dock} data-away={(!phone && dockAway) || undefined}>
                {controls}
                {timeline}
                <nav className={styles.jump} aria-label={t("sections")}>
                  {parts.map((p, i) => (
                    <button key={p.id} type="button" className="focus-ring" onClick={() => goToSection(host, p.id)}>
                      {p.label}
                      {p.id === "bookmarks" && <small>{p.count}</small>}
                      {i === parts.length - 1 && <ChevronDown aria-hidden />}
                    </button>
                  ))}
                </nav>
              </div>
            </div>
            {phone && <SceneLead className={styles.below}>{text}</SceneLead>}
            {below && (
              <>
                {marks.bookmarks.length > 0 && (
                  <Section id="bookmarks" title={tm("bookmarks")} count={marks.bookmarks.length}>
                    <BookmarkStrip
                      bookmarks={marks.bookmarks} href={(b) => playHref(id, bookmarkAt(b))} look={look} placeOf={several ? (b) => discName(b.discNumber ?? 1) : null} flat={flat} reveal={reveal}
                      onPlay={(b) => play.play(bookmarkAt(b))}
                      onEdit={setEditing} onRemove={marks.remove} onPick={setPicked} onHover={setHovered}
                    />
                  </Section>
                )}
                {movie.cast.length > 0 && (
                  <Section id="cast" title={tm("cast")} count={movie.cast.length} onContextMenu={contextMenu("cast")}>
                    <PosterStrip
                      label={tm("cast")} wrap={{ cell: 8.6, rows: 2 }} phoneRows={3}
                      entries={castEntries}
                      onOpen={(i, el) => stage.open(sceneOf(items.person(movie.cast[i])), el)}
                    />
                  </Section>
                )}
                {!!related.data?.length && (
                  <Section id="related" title={t("related")} onContextMenu={contextMenu("related")}>
                    <PosterStrip
                      label={t("related")} wrap={{ cell: 8.6, rows: 2 }} phoneRows={3}
                      entries={relatedEntries}
                      onOpen={(i) => {
                        const scene = sceneOf(items.film(related.data[i].film));
                        getStage().travel(scene, "slide", 1);
                        stage.open(scene);
                      }}
                    />
                  </Section>
                )}
                {!partial && (
                  <Section id="dossier" title={t("dossier")}>
                    <Dossier movie={movie} onDisc={(disc) => play.play({ disc, t: 0 })} onMediaInfo={() => setPanel("info")} />
                  </Section>
                )}
              </>
            )}
            {!phone && <Edges prev={prev?.title ?? null} next={next?.title ?? null} onStep={step} />}
          </>
        )}
      </SceneFrame>

      {panel === "metadata" && <MovieMetadataEditor movieId={id} open onOpenChange={(o) => !o && setPanel(null)} />}
      {panel === "images" && movie && <ImageEditorDialog open onOpenChange={(o) => !o && setPanel(null)} entityType="movie" entityId={id} entityName={movie.title} />}
      {panel === "info" && <MediaInfoDialog movieId={id} open onOpenChange={(o) => !o && setPanel(null)} />}
      {panel === "rating" && movie && (
        <StarRatingDialog
          open onOpenChange={(o) => !o && setPanel(null)} value={mine} dimensions={prefs?.movieRatingDimensions ?? []}
          dimensionRatings={movie.userData?.dimensionRatings} dimensionWeights={prefs?.movieDimensionWeights}
          onSave={(rating, dims) => {
            patchUserData(client, "movie", id, { personalRating: rating, dimensionRatings: dims ?? null });
            actions.rate("movie", id, rating, dims);
          }}
        />
      )}
      {panel === "grab" && movie && (
        <FrameScrubber
          movieId={id} runtimeSeconds={movie.runtimeSeconds || (movie.runtimeMinutes ?? 0) * 60} discCount={movie.discCount ?? 1}
          discs={movie.discs.map((d) => ({ discNumber: d.discNumber, label: d.label ?? undefined, runtimeSeconds: d.runtimeSeconds }))}
          bookmarks={marks.bookmarks.map((b) => ({ ...b, discNumber: b.discNumber ?? 1, iconType: b.iconType ?? undefined, note: b.note ?? undefined }))}
          customIcons={custom.map((c) => ({ ...c, dotColor: c.dotColor ?? undefined }))} disabledIconIds={prefs?.disabledBookmarkIcons}
          cast={movie.cast.map((c) => ({ id: c.id, name: c.name, photoPath: c.photoPath }))} onClose={() => setPanel(null)}
        />
      )}
      {panel === "delete" && movie && <DeleteFilm title={movie.title} onConfirm={(files) => remove.mutate(files)} onClose={() => setPanel(null)} />}
      {editing && (
        <BookmarkEditor
          key={editing.id} bookmark={editing} place={several ? discName(editing.discNumber ?? 1) : null} look={look} custom={custom} disabled={prefs?.disabledBookmarkIcons}
          onSave={(edit) => marks.save(editing, edit)} onRemove={() => marks.remove(editing)} onClose={() => setEditing(null)}
        />
      )}
      <ItemMenu request={menu} onClose={() => setMenu(null)} actions={menuActions} />

      <GlassToast visible={!!marks.removed} position="top" className={styles.toast}>
        {t("bookmarkRemoved")}
        <button type="button" className="focus-ring" onClick={marks.undo}>{t("undo")}</button>
      </GlassToast>
      {!marks.removed && play.notice}
      {errorToast}
      {actions.errorToast}
    </div>
  );
}

/** Year, length, kinds, certificate, public score. */
function Facts({ movie: m }: { movie: Movie }) {
  const t = useTranslations("detail");
  const minutes = m.runtimeMinutes || Math.round((m.runtimeSeconds ?? 0) / 60);
  const h = Math.floor(minutes / 60);
  const lib = m.mediaLibraryId ? `libraryId=${m.mediaLibraryId}&` : "";
  return (
    <SceneFacts
      items={[
        m.year || m.premiereDate?.slice(0, 4),
        minutes ? (h ? t("hours", { h, m: minutes % 60 }) : t("minutes", { m: minutes })) : null,
        m.genres.length > 0 && <Genres genres={m.genres} href={(g) => `/movies?${lib}genre=${encodeURIComponent(g)}`} />,
        m.officialRating,
        m.communityRating ? <Score value={m.communityRating} /> : null,
      ]}
    />
  );
}
