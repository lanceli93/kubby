"use client";

import { startTransition, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { BookmarkPlus, CheckCircle2, ChevronDown, Ellipsis, Expand, Heart, ImageIcon, Info, MonitorPlay, Pencil, Trash2 } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { GlassToast } from "@/components/ui/glass-toast";
import { fetchOk, useErrorToast } from "@/components/shared/use-error-toast";
import { useIsAdmin } from "@/hooks/use-is-admin";
import { useIsMobile } from "@/hooks/use-mobile";
import { useUserPreferences } from "@/hooks/use-user-preferences";
import { glassMoved } from "@/liquid/glass-registry";
import {
  PosterStrip, SceneFacts, SceneFrame, SceneLead, SceneLink, SceneRating, SceneRows, SceneText, SceneTitle, SceneTool, SceneTools, comesBack, glide, glideIntoView, overlayOpen, type StripEntry,
} from "@/liquid/scene";
import { getStage, sceneOf, useLiquidStage, useStageScene } from "@/liquid/stage/liquid-stage";
import { ItemMenu, type MenuRequest } from "@/liquid/wall/item-menu";
import { useWallActions } from "@/liquid/wall/use-actions";
import { BookmarkEditor } from "./bookmark-editor";
import { useBookmarkLook } from "./bookmark-look";
import { BookmarkStrip } from "./bookmark-strip";
import { Dossier } from "./dossier";
import { makeLanes } from "./lanes";
import { Edges, PlayCluster, useScrolledAway } from "./play-cluster";
import { Section } from "./section";
import { useStageItems } from "./stage-items";
import { Timeline } from "./timeline";
import type { Bookmark, Movie } from "./types";
import { useBookmarks } from "./use-bookmarks";
import { patchUserData, useMovie, usePrefetchMovies } from "./use-movie";
import { useNeighbours } from "./use-neighbours";
import { usePlay } from "./use-play";
import { useRelated, type Reason } from "./use-related";
import styles from "./detail.module.css";

// Opened rarely, loaded on first use.
const MovieMetadataEditor = dynamic(() => import("@/components/movie/movie-metadata-editor").then((m) => m.MovieMetadataEditor), { ssr: false });
const MediaInfoDialog = dynamic(() => import("@/components/movie/media-info-dialog").then((m) => m.MediaInfoDialog), { ssr: false });
const ImageEditorDialog = dynamic(() => import("@/components/shared/image-editor-dialog").then((m) => m.ImageEditorDialog), { ssr: false });
const StarRatingDialog = dynamic(() => import("@/components/movie/star-rating-dialog").then((m) => m.StarRatingDialog), { ssr: false });
const FrameScrubber = dynamic(() => import("@/components/movie/frame-scrubber").then((m) => m.FrameScrubber), { ssr: false });
const DeleteFilm = dynamic(() => import("./delete-film").then((m) => m.DeleteFilm), { ssr: false });

type Panel = "metadata" | "images" | "info" | "rating" | "delete" | "grab";
type Part = "bookmarks" | "cast" | "related" | "dossier";

/** Room for the header above a section, rem. */
const HEAD = 5.6;
/** Stepping while the bare picture is shown keeps it bare. */
let bareNext = false;

export function MovieDetail({ id }: { id: string }) {
  const t = useTranslations("detail");
  const tm = useTranslations("movies");
  const tg = useTranslations("metadata");
  const state = useMovie(id);
  const { movie, partial } = state;
  const router = useRouter();
  const client = useQueryClient();
  const isAdmin = useIsAdmin();
  const phone = useIsMobile();
  const { data: prefs } = useUserPreferences();
  const { showError, errorToast } = useErrorToast();
  const actions = useWallActions();
  const items = useStageItems();
  const { look, custom } = useBookmarkLook();
  const marks = useBookmarks(id, showError);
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
  const [bare, setBare] = useState(() => bareNext);
  useEffect(() => {
    bareNext = false;
  }, []);

  // ── the picture behind
  const fx = prefs?.showTierEffects !== false;
  const mine = movie?.userData?.personalRating || null;
  const film = useMemo(() => (movie ? items.film({ ...movie, personalRating: mine }) : null), [movie, mine, items]);
  const known = film && movie?.fanartPath !== undefined; // some lists leave the still out
  useStageScene(known ? { ...sceneOf(film), scrim: phone ? "bottom" : "left" } : null);
  const stage = useLiquidStage();
  const flat = stage.status === "unsupported";
  // what is below the first screen waits until the picture has arrived, so opening stays smooth
  const [below, setBelow] = useState(() => comesBack(id));
  const arrived = flat || (stage.sceneReady && stage.sceneId === id);
  useEffect(() => {
    if (below || !arrived) return;
    const timer = setTimeout(() => startTransition(() => setBelow(true)), 180);
    return () => clearTimeout(timer);
  }, [below, arrived]);
  const { step, prev, next } = useNeighbours(movie, fx);
  usePrefetchMovies([prev?.id, next?.id]);
  const related = useRelated(movie, !partial);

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
  const goTo = (part: Part) => {
    const el = host?.querySelector<HTMLElement>(`[data-section="${part}"]`);
    if (el) glideIntoView(el, HEAD * (parseFloat(getComputedStyle(document.documentElement).fontSize) || 16));
  };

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
    patchUserData(client, id, what === "isPlayed" ? { isPlayed: on, playbackPositionSeconds: 0, currentDisc: 1 } : { isFavorite: on });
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

  // ── keyboard
  const keys = (e: KeyboardEvent) => {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || overlayOpen()) return;
    const el = e.target as HTMLElement;
    if (el.closest("input, textarea, select, [contenteditable=true]")) return;
    const focused = el.closest<HTMLElement>("a, button, [tabindex='0']");
    const tile = el.closest("[data-tile]");
    const scroller = host?.querySelector<HTMLElement>("[data-scene-scroll]");
    switch (e.key) {
      case "ArrowLeft":
      case "ArrowRight":
        step(e.key === "ArrowRight" ? 1 : -1);
        break;
      case "ArrowDown":
      case "ArrowUp": {
        // the strips move the focus inside themselves; at their edge it comes here
        const lists = [...(host?.querySelectorAll<HTMLElement>("[role=list]") ?? [])].filter((l) => l.querySelector("[data-tile]"));
        const at = tile ? lists.findIndex((l) => l.contains(tile)) : -1;
        const to = e.key === "ArrowDown" ? at + 1 : at - 1;
        if (to >= lists.length) {
          if (scroller) glide(scroller, scroller.scrollHeight);
          break;
        }
        if (to < 0) {
          focused?.blur();
          if (scroller) glide(scroller, 0);
          break;
        }
        lists[to].querySelector<HTMLElement>("[data-tile][tabindex='0']")?.focus({ preventScroll: true });
        const part = lists[to].closest<HTMLElement>("[data-section]")?.dataset.section as Part | undefined;
        if (part) goTo(part);
        break;
      }
      case "PageDown":
      case "PageUp":
        if (scroller) glide(scroller, scroller.scrollTop + (e.key === "PageDown" ? 0.8 : -0.8) * scroller.clientHeight);
        break;
      case "Home":
      case "End":
        if (scroller) glide(scroller, e.key === "Home" ? 0 : scroller.scrollHeight);
        break;
      case "Enter":
      case " ":
        if (focused) return; // it has its own meaning there
        play.play(resume ? { disc: resume.disc, t: resume.seconds } : { disc: 1, t: 0 });
        break;
      case "Escape":
        if (tile) focused?.blur();
        else if (history.length > 1) router.back(); // one step, like the button at the top
        else stage.back();
        break;
      default:
        return;
    }
    e.preventDefault();
  };
  const onKey = useRef(keys);
  useEffect(() => {
    onKey.current = keys;
  });
  useEffect(() => {
    const f = (e: KeyboardEvent) => onKey.current(e);
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, []);

  const endBare = useCallback(() => setBare(false), []);
  // Only the picture: the shell's controls go too, and stepping stays possible.
  // Registered before SceneFrame listens for "any key ends it".
  const onBareKey = useRef<(e: KeyboardEvent) => void>(() => {});
  useEffect(() => {
    onBareKey.current = (e) => {
      if (!bare || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      bareNext = true;
      if (!step(e.key === "ArrowRight" ? 1 : -1)) bareNext = false;
    };
  });
  useLayoutEffect(() => {
    const f = (e: KeyboardEvent) => onBareKey.current(e);
    window.addEventListener("keydown", f, true);
    return () => window.removeEventListener("keydown", f, true);
  }, []);
  useLayoutEffect(() => {
    if (!bare) return;
    const shell = [...document.querySelectorAll(".lq-header, .lq-tabs")];
    document.documentElement.dataset.bareStill = "";
    shell.forEach((el) => el.setAttribute("data-glass-hidden", ""));
    glassMoved();
    return () => {
      delete document.documentElement.dataset.bareStill;
      shell.forEach((el) => el.removeAttribute("data-glass-hidden"));
      glassMoved();
    };
  }, [bare]);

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
      <Credits movie={movie} partial={partial} />
    </>
  );
  const controls = (
    <PlayCluster play={play} resume={resume} prev={prev?.title ?? null} next={next?.title ?? null} onStep={step} />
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
      <SceneFrame scroll bare={bare} onBareEnd={endBare} fallback={movie?.fanartPath} id={id} ready={!!movie && !play.leaving}>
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
                  {movie.fanartPath && <SceneTool icon={<Expand />} label={tm("viewFanart")} onClick={() => setBare(true)} />}
                  {!!(movie.runtimeSeconds || movie.runtimeMinutes) && !partial && (
                    <SceneTool icon={<BookmarkPlus />} label={tm("addBookmark")} onClick={() => setPanel("grab")} />
                  )}
                  {play.player && (
                    <SceneTool
                      icon={<MonitorPlay />} label={t("externalPlayer", { player: play.player })} active={play.external}
                      className={play.external ? styles.on : undefined} onClick={() => void play.toggleExternal()}
                    />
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
                      {!play.player && (
                        <DropdownMenuItem onClick={() => void play.toggleExternal()}><MonitorPlay className="h-4 w-4" />{t("useExternal")}</DropdownMenuItem>
                      )}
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
                    <button key={p.id} type="button" className="focus-ring" onClick={() => goTo(p.id)}>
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
                      movieId={id} bookmarks={marks.bookmarks} look={look} discName={several ? discName : null} flat={flat} reveal={reveal}
                      onPlay={(b) => play.play({ disc: b.discNumber ?? 1, t: b.timestampSeconds, view: b.viewState, bookmark: true })}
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
            patchUserData(client, id, { personalRating: rating, dimensionRatings: dims ?? null });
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
          key={editing.id} bookmark={editing} disc={several ? discName(editing.discNumber ?? 1) : null} look={look} custom={custom} disabled={prefs?.disabledBookmarkIcons}
          onSave={(edit) => marks.save(editing.id, edit)} onRemove={() => marks.remove(editing)} onClose={() => setEditing(null)}
        />
      )}
      <ItemMenu request={menu} onClose={() => setMenu(null)} actions={menuActions} />

      <GlassToast visible={!!marks.removed} position="top" className={styles.toast}>
        {t("bookmarkRemoved")}
        <button type="button" className="focus-ring" onClick={marks.undo}>{t("undo")}</button>
      </GlassToast>
      <GlassToast visible={!!play.notice && !marks.removed} success={play.notice?.good} position="top" className={styles.toast}>
        {play.notice?.text}
        {play.notice?.link && <Link href={play.notice.link.href} className="focus-ring">{play.notice.link.label}</Link>}
      </GlassToast>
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
        m.genres.length > 0 && (
          <span className={styles.genres}>
            {m.genres.map((g, i) => (
              <span key={g}>{i > 0 && " / "}<SceneLink href={`/movies?${lib}genre=${encodeURIComponent(g)}`}>{g}</SceneLink></span>
            ))}
          </span>
        ),
        m.officialRating,
        m.communityRating ? <span className={styles.tmdb}><small>TMDB</small> {m.communityRating.toFixed(1)}</span> : null,
      ]}
    />
  );
}

const LEAD_CAST = 4;

function Credits({ movie: m, partial }: { movie: Movie; partial: boolean }) {
  const tm = useTranslations("movies");
  const t = useTranslations("detail");
  // the lines are kept free until the names arrive, so nothing jumps
  if (partial) return <SceneRows rows={[tm("director"), t("starring")].map((label) => ({ label, value: "\u00a0" }))} />;
  const names = (l: { id: string; name: string }[]) =>
    l.length > 0 && (
      <span className={styles.credit}>
        {l.map((p, i) => <span key={p.id}>{i > 0 && t("comma")}<SceneLink href={`/people/${p.id}`}>{p.name}</SceneLink></span>)}
      </span>
    );
  return <SceneRows rows={[{ label: tm("director"), value: names(m.directors.slice(0, 3)) }, { label: t("starring"), value: names(m.cast.slice(0, LEAD_CAST)) }]} />;
}

/** The role may be cut short, the age never. */
function Role({ role, age }: { role?: string | null; age?: number | null }) {
  const t = useTranslations("detail");
  return (
    <span className={styles.part}>
      {role && <span>{role}</span>}
      {age != null && <b>{t("age", { age })}</b>}
    </span>
  );
}

function Why({ why, year }: { why: Reason; year?: number | null }) {
  const t = useTranslations("detail");
  const text = why.kind === "director" ? t("sameDirector") : why.kind === "new" ? t("recentlyAdded") : why.name;
  return <span className={styles.part}>{year && <b>{year}</b>}<span>{text}</span></span>;
}
