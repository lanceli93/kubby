"use client";

import { useCallback, useMemo, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { CheckCheck, ChevronDown, CircleDashed, Ellipsis, Expand, Heart, ImageIcon, Info, Pencil, Trash2 } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { GlassToast } from "@/components/ui/glass-toast";
import { fetchOk, useErrorToast } from "@/components/shared/use-error-toast";
import { useIsAdmin } from "@/hooks/use-is-admin";
import { useIsMobile } from "@/hooks/use-mobile";
import { useUserPreferences } from "@/hooks/use-user-preferences";
import { inOrder, nextEpisode } from "@/lib/tv/next-episode";
import {
  PosterStrip, SceneFacts, SceneFrame, SceneLead, SceneRating, SceneText, SceneTitle, SceneTool, SceneTools, type StripEntry,
} from "../scene";
import { BookmarkEditor } from "../detail/bookmark-editor";
import { useBookmarkLook } from "../detail/bookmark-look";
import { BookmarkStrip } from "../detail/bookmark-strip";
import { Credits, Genres, Role, Score, Why } from "../detail/credits";
import { clock } from "../detail/format";
import { Edges, PlayCluster, useScrolledAway } from "../detail/play-cluster";
import { Section } from "../detail/section";
import { useStageItems } from "../detail/stage-items";
import { useBookmarks, type BookmarkSource } from "../detail/use-bookmarks";
import { useNeighbours } from "../detail/use-neighbours";
import { goToSection, useBare, useBelow, usePageKeys } from "../detail/use-page";
import { useRelated } from "../detail/use-related";
import { patchUserData, usePrefetch } from "../detail/use-title";
import { useUnderSlab } from "../stage/hooks";
import { getStage, sceneOf, useLiquidStage, useStageScene } from "../stage/liquid-stage";
import { ItemMenu, type MenuRequest } from "../wall/item-menu";
import { useWallActions } from "../wall/use-actions";
import { EpisodeGrid } from "./episode-grid";
import { EpisodeMenu, type EpisodeRequest } from "./episode-menu";
import { halfway, minutesOf, touched } from "./episodes";
import { SeasonPicker } from "./season-picker";
import { SeasonTube } from "./season-tube";
import { ShowDossier, filterHref } from "./show-dossier";
import { bookmarkPage, useEpisodePlay } from "./use-episode-play";
import { useEpisodeWrites } from "./use-episodes";
import { useShow } from "./use-show";
import { useEpisodeWords } from "./words";
import type { Episode, Show, ShowBookmark } from "./types";
import detail from "../detail/detail.module.css";
import styles from "./show.module.css";

// Opened rarely, loaded on first use.
const TvShowMetadataEditor = dynamic(() => import("@/components/tv/tv-show-metadata-editor").then((m) => m.TvShowMetadataEditor), { ssr: false });
const MediaInfoDialog = dynamic(() => import("@/components/movie/media-info-dialog").then((m) => m.MediaInfoDialog), { ssr: false });
const ImageEditorDialog = dynamic(() => import("@/components/shared/image-editor-dialog").then((m) => m.ImageEditorDialog), { ssr: false });
const StarRatingDialog = dynamic(() => import("@/components/movie/star-rating-dialog").then((m) => m.StarRatingDialog), { ssr: false });
const DeleteFilm = dynamic(() => import("../detail/delete-film").then((m) => m.DeleteFilm), { ssr: false });

type Panel = "metadata" | "images" | "rating" | "delete";

const marksOf = (id: string): BookmarkSource<ShowBookmark> => ({
  key: ["tv-show-bookmarks", id],
  list: `/api/tv/${id}/bookmarks`,
  one: (b) => `/api/tv/episodes/${b.episodeId}/bookmarks/${b.id}`,
  order: (a, b) => a.seasonNumber - b.seasonNumber || a.episodeNumber - b.episodeNumber || a.timestampSeconds - b.timestampSeconds,
});

export function ShowPage({ id }: { id: string }) {
  const t = useTranslations("show");
  const td = useTranslations("detail");
  const tm = useTranslations("movies");
  const tg = useTranslations("metadata");
  const tv = useTranslations("tv");
  const words = useEpisodeWords();
  const { data: show, partial, ...state } = useShow(id);
  const router = useRouter();
  const client = useQueryClient();
  const isAdmin = useIsAdmin();
  const phone = useIsMobile();
  const { data: prefs } = useUserPreferences();
  const { showError, errorToast } = useErrorToast();
  const actions = useWallActions();
  const items = useStageItems();
  const { look, custom } = useBookmarkLook();
  const source = useMemo(() => marksOf(id), [id]);
  const marks = useBookmarks(source, showError);
  const writes = useEpisodeWrites(id, showError);
  const [host, setHost] = useState<HTMLElement | null>(null);

  const [panel, setPanel] = useState<Panel | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [rated, setRated] = useState<Episode | null>(null);
  const [editing, setEditing] = useState<ShowBookmark | null>(null);
  const [menu, setMenu] = useState<MenuRequest | null>(null);
  const [asked, setAsked] = useState<EpisodeRequest | null>(null);
  const [picked, setPicked] = useState<number | null>(null);
  // the dock goes as one piece before it reaches the header
  const [dock, dockAway] = useScrolledAway<HTMLDivElement>(104);

  // ── what plays next, and its season
  const episodes = useMemo(() => inOrder(show?.seasons.flatMap((s) => s.episodes) ?? []), [show?.seasons]);
  const seasons = useMemo(() => {
    const l = (show?.seasons ?? []).filter((s) => s.episodes.length);
    return [...l.filter((s) => s.seasonNumber > 0), ...l.filter((s) => s.seasonNumber === 0)];
  }, [show?.seasons]);
  const next = useMemo(() => nextEpisode(episodes), [episodes]);
  const season = seasons.find((s) => s.seasonNumber === picked) ?? seasons.find((s) => s.seasonNumber === next?.seasonNumber) ?? null;
  const play = useEpisodePlay(next);

  // ── the picture behind
  const fx = prefs?.showTierEffects !== false;
  const mine = show?.userData?.personalRating || null;
  const own = useMemo(() => (show ? items.show({ ...show, personalRating: mine }) : null), [show, mine, items]);
  const known = own && show?.fanartPath !== undefined;
  useStageScene(known ? { ...sceneOf(own), scrim: phone ? "bottom" : "left" } : null);
  const stage = useLiquidStage();
  const flat = stage.status === "unsupported";
  const below = useBelow(id);
  const { step, prev, next: after } = useNeighbours("show", show, fx);
  usePrefetch("show", [prev?.id, after?.id]);
  const related = useRelated("show", show, !partial);
  const bare = useBare(step);
  usePageKeys(host, step, () => next && play.play(next));

  // ── below the first screen: only what there is something in
  const n = marks.bookmarks.length;
  const parts = show
    ? [
        ...(seasons.length ? [{ id: "episodes", label: t("episodes"), count: 0 }] : []),
        ...(n ? [{ id: "bookmarks", label: tm("bookmarks"), count: n }] : []),
        ...(show.cast.length ? [{ id: "cast", label: tm("cast"), count: show.cast.length }] : []),
        ...(related.data?.length ? [{ id: "related", label: td("related"), count: 0 }] : []),
        ...(partial ? [] : [{ id: "dossier", label: td("dossier"), count: 0 }]),
      ]
    : [];

  // ── pictures of the sections
  const castEntries = useMemo<StripEntry[]>(
    () => (show?.cast ?? []).map((c) => ({
      item: items.tvPerson(c), href: `/tv/people/${c.id}`, label: [c.name, c.role].filter(Boolean).join(", "), caption: [c.name, <Role key="p" role={c.role} age={c.ageAtRelease} />],
    })),
    [show?.cast, items],
  );
  const relatedEntries = useMemo<StripEntry[]>(
    () => (related.data ?? []).map(({ film: f, why }) => ({
      item: items.show(f), href: `/tv/${f.id}`, label: f.year ? `${f.title} (${f.year})` : f.title, caption: [f.title, <Why key="w" why={why} year={f.year} />],
    })),
    [related.data, items],
  );

  // ── writes
  const favorite = () => {
    const on = !show?.userData?.isFavorite;
    patchUserData(client, "show", id, { isFavorite: on });
    actions.favorite("show", id, on);
  };
  const upTo = (e: Episode) => {
    // specials are extras: neither do they come before anything, nor anything before them
    const row = episodes.filter((x) => (x.seasonNumber === 0) === (e.seasonNumber === 0));
    writes.watched(row.slice(0, row.findIndex((x) => x.id === e.id) + 1), true);
  };
  const watch = useCallback((e: Episode, on: boolean) => writes.watched([e], on), [writes]);
  const remove = useMutation({
    mutationFn: (files: boolean) => fetchOk(`/api/tv/${id}${files ? "?deleteFiles=true" : ""}`, { method: "DELETE" }),
    onSuccess: () => {
      for (const k of ["tv-shows", "tv-people", "tv-next-up", "libraries"]) void client.invalidateQueries({ queryKey: [k] });
      router.replace(show?.mediaLibraryId ? `/tv?libraryId=${show.mediaLibraryId}` : "/tv");
    },
    onError: () => showError(tg("deleteFailed")),
  });
  // the menus on cast and related shows change things this page shows
  const menuActions = useMemo<typeof actions>(() => {
    const refresh = () => setTimeout(() => void client.invalidateQueries({ queryKey: ["tv-show", id] }), 400);
    return {
      ...actions,
      favorite: (k, i, on) => { actions.favorite(k, i, on); refresh(); },
      rate: (k, i, r, d) => { actions.rate(k, i, r, d); refresh(); },
    };
  }, [actions, client, id]);

  if (state.failed && !show)
    return (
      <div className={detail.missing}>
        <h1>{state.missing ? t("notFound") : t("failed")}</h1>
        {state.missing ? <Link href="/tv" className="focus-ring">{td("toLibrary")}</Link> : <button type="button" className="focus-ring" onClick={state.retry}>{td("retry")}</button>}
      </div>
    );

  const text = show && (
    <>
      {show.tagline && <p className={detail.tagline}>{show.tagline}</p>}
      {show.overview && <SceneText>{show.overview}</SceneText>}
      <Credits title={show} kind="tvPerson" partial={partial} />
    </>
  );
  // an untouched season says nothing the grid below does not say better
  const tube = season && season.episodes.length > 1 && touched(episodes);
  const player = play.choice.current;
  const at = next && `${words.place(next)}${words.name(next) ? ` · ${words.name(next)}` : ""}`;
  const over = !!next?.isPlayed; // everything has been watched
  const resume = next && halfway(next) ? td("resumeFrom", { time: clock(next.playbackPositionSeconds) }) : null;
  const label = !next ? tm("play") : player !== "web" ? `${tm("playExternal", { player })}: ${at}` : t("play", { name: at! });
  const contextMenu = (list: "cast" | "related") => (e: React.MouseEvent) => {
    const i = Number((e.target as HTMLElement).closest("[role=listitem]")?.querySelector<HTMLElement>("[data-tile]")?.dataset.tile ?? -1);
    if (i < 0 || !show) return;
    e.preventDefault();
    const where = { x: e.clientX, y: e.clientY };
    if (list === "related") setMenu({ entry: { kind: "show", section: "grid", movie: related.data![i].film }, ...where });
    else setMenu({ entry: { kind: "tvPerson", section: "grid", person: { ...show.cast[i], type: "actor", isFavorite: !!show.cast[i].isFavorite, movieCount: 0 } }, ...where });
  };
  const seen = episodes.filter((e) => e.isPlayed).length;
  const placeOf = (b: ShowBookmark) => words.place(b);

  return (
    <div ref={setHost} className={detail.page}>
      <SceneFrame scroll bare={bare.bare} onBareEnd={bare.end} fallback={show?.fanartPath} id={id} ready={!!show && !play.leaving}>
        {show && (
          <>
            <div className={detail.first}>
              <SceneLead className={detail.lead}>
                <SceneTitle rating={fx ? mine : null} id={id}>{show.title}</SceneTitle>
                <Facts show={show} episodes={episodes} />
                <SceneTools>
                  <SceneRating value={mine} onClick={() => setPanel("rating")} />
                  <SceneTool
                    icon={<Heart className={show.userData?.isFavorite ? "fill-current" : ""} />} label={tm("favorite")} active={!!show.userData?.isFavorite}
                    className={show.userData?.isFavorite ? detail.loved : undefined} onClick={favorite}
                  />
                  {show.fanartPath && <SceneTool icon={<Expand />} label={tm("viewFanart")} onClick={bare.show} />}
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <SceneTool icon={<Ellipsis />} label={tm("moreOptions")} />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="start" className="w-56">
                      {isAdmin && (
                        <>
                          <DropdownMenuItem onClick={() => setPanel("metadata")}><Pencil className="h-4 w-4" />{tm("editMetadata")}</DropdownMenuItem>
                          <DropdownMenuItem onClick={() => setPanel("images")}><ImageIcon className="h-4 w-4" />{tg("editImages")}</DropdownMenuItem>
                        </>
                      )}
                      {next && <DropdownMenuItem onClick={() => setInfo(next.id)}><Info className="h-4 w-4" />{tm("mediaInfo")}</DropdownMenuItem>}
                      {episodes.length > 0 && (isAdmin || next) && <DropdownMenuSeparator />}
                      {seen < episodes.length && <DropdownMenuItem onClick={() => writes.watched(episodes, true, true)}><CheckCheck className="h-4 w-4" />{t("markAll")}</DropdownMenuItem>}
                      {touched(episodes) && <DropdownMenuItem onClick={() => writes.watched(episodes, false, true)}><CircleDashed className="h-4 w-4" />{t("unmarkAll")}</DropdownMenuItem>}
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
              <div ref={dock} className={detail.dock} data-away={(!phone && dockAway) || undefined}>
                {next && (
                  <PlayCluster
                    choice={play.choice} onNotSaved={play.notSaved} label={label} onPlay={(p) => play.play(next, p)} prev={prev?.title ?? null} next={after?.title ?? null} onStep={step}
                    line={
                      <Line alone={!tube}>
                        <b title={at!}>{at}</b>
                        {resume ? (
                          <>
                            <span>{resume}</span>
                            <button type="button" className="focus-ring" onClick={() => play.play(next, undefined, 0)}>{td("fromStart")}</button>
                          </>
                        ) : over ? <span>{t("allSeen")}</span> : !tube && minutesOf(next) > 0 && <span>{words.minutes(minutesOf(next))}</span>}
                      </Line>
                    }
                  />
                )}
                {tube && (
                  <SeasonTube
                    key={season.id} host={host} season={season} next={next} flat={flat} away={!phone && dockAway} onPlay={(e) => play.play(e)} onWatched={watch}
                  />
                )}
                <nav className={detail.jump} aria-label={t("sections")}>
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
            {phone && <SceneLead className={detail.below}>{text}</SceneLead>}
            {below && (
              <>
                {season && (
                  <Section id="episodes" title={t("episodes")} aside={<SeasonPicker seasons={seasons} value={season.seasonNumber} onPick={setPicked} />}>
                    <EpisodeGrid season={season} next={next} flat={flat} onPlay={(e) => play.play(e)} onWatched={watch} onRate={setRated} onMenu={setAsked} />
                  </Section>
                )}
                {n > 0 && (
                  <Section id="bookmarks" title={tm("bookmarks")} count={n}>
                    <BookmarkStrip bookmarks={marks.bookmarks} href={bookmarkPage} look={look} placeOf={placeOf} flat={flat} onPlay={play.playMark} onEdit={setEditing} onRemove={marks.remove} />
                  </Section>
                )}
                {show.cast.length > 0 && (
                  <Section id="cast" title={tm("cast")} count={show.cast.length} onContextMenu={contextMenu("cast")}>
                    <PosterStrip label={tm("cast")} wrap={{ cell: 8.6, rows: 2 }} phoneRows={3} entries={castEntries} onOpen={(i, el) => stage.open(sceneOf(items.tvPerson(show.cast[i])), el)} />
                  </Section>
                )}
                {!!related.data?.length && (
                  <Section id="related" title={td("related")} onContextMenu={contextMenu("related")}>
                    <PosterStrip
                      label={td("related")} wrap={{ cell: 8.6, rows: 2 }} phoneRows={3} entries={relatedEntries}
                      onOpen={(i) => {
                        const scene = sceneOf(items.show(related.data[i].film));
                        getStage().travel(scene, "slide", 1);
                        stage.open(scene);
                      }}
                    />
                  </Section>
                )}
                {!partial && (
                  <Section id="dossier" title={td("dossier")}>
                    <ShowDossier show={show} sample={episodes[0] ?? null} onMediaInfo={() => setInfo(episodes[0].id)} />
                  </Section>
                )}
              </>
            )}
            {!phone && <Edges prev={prev?.title ?? null} next={after?.title ?? null} onStep={step} />}
          </>
        )}
      </SceneFrame>

      {panel === "metadata" && <TvShowMetadataEditor showId={id} open onOpenChange={(o) => !o && setPanel(null)} />}
      {panel === "images" && show && <ImageEditorDialog open onOpenChange={(o) => !o && setPanel(null)} entityType="tvshow" entityId={id} entityName={show.title} />}
      {info && <MediaInfoDialog movieId={info} apiBase="/api/tv/episodes" open onOpenChange={(o) => !o && setInfo(null)} />}
      {panel === "rating" && show && (
        <StarRatingDialog
          open onOpenChange={(o) => !o && setPanel(null)} value={mine} dimensions={prefs?.tvShowRatingDimensions ?? []}
          dimensionRatings={show.userData?.dimensionRatings} dimensionWeights={prefs?.tvShowDimensionWeights}
          onSave={(rating, dims) => {
            patchUserData(client, "show", id, { personalRating: rating, dimensionRatings: dims ?? null });
            actions.rate("show", id, rating, dims);
          }}
        />
      )}
      {/* one number: the parts of a rating are only kept for whole shows */}
      {rated && <StarRatingDialog open onOpenChange={(o) => !o && setRated(null)} value={rated.personalRating ?? null} onSave={(rating) => writes.rate(rated, rating)} />}
      {panel === "delete" && show && (
        <DeleteFilm
          title={show.title} words={{ text: tv("confirmDeleteShow"), files: tv("deleteLocalFiles"), warning: tv("deleteLocalFilesWarning") }}
          onConfirm={(files) => remove.mutate(files)} onClose={() => setPanel(null)}
        />
      )}
      {editing && (
        <BookmarkEditor
          key={editing.id} bookmark={editing} place={placeOf(editing)} look={look} custom={custom} disabled={prefs?.disabledBookmarkIcons}
          onSave={(edit) => marks.save(editing, edit)} onRemove={() => marks.remove(editing)} onClose={() => setEditing(null)}
        />
      )}
      <ItemMenu request={menu} onClose={() => setMenu(null)} actions={menuActions} />
      <EpisodeMenu
        request={asked} onClose={() => setAsked(null)} player={player} other={play.choice.other} onPlay={play.play}
        onWatched={watch} onUpTo={upTo} onRate={setRated} onInfo={(e) => setInfo(e.id)}
      />

      <GlassToast visible={!!marks.removed} position="top" className={detail.toast}>
        {td("bookmarkRemoved")}
        <button type="button" className="focus-ring" onClick={marks.undo}>{td("undo")}</button>
      </GlassToast>
      <GlassToast visible={!marks.removed && !!writes.done} position="top" className={detail.toast}>
        {writes.done && t(writes.done.on ? "marked" : "unmarked", { count: writes.done.count })}
        <button type="button" className="focus-ring" onClick={writes.undo}>{td("undo")}</button>
      </GlassToast>
      {!marks.removed && !writes.done && play.notice}
      {errorToast}
      {actions.errorToast}
    </div>
  );
}

/** What plays, next to the drop. */
function Line({ alone, children }: { alone: boolean; children: ReactNode }) {
  const under = useUnderSlab<HTMLParagraphElement>(); // on phones the lens opens over it
  return <p ref={under} className={styles.line} data-alone={alone || undefined}>{children}</p>;
}

const yearOf = (day: string | null | undefined) => (day && /^\d{4}/.exec(day)?.[0]) || null;

/** Years, size, kinds, certificate, whether it goes on, public score. */
function Facts({ show: s, episodes }: { show: Show; episodes: Episode[] }) {
  const t = useTranslations("show");
  const tv = useTranslations("tv");
  const tw = useTranslations("tvWall");
  const first = s.year ? String(s.year) : yearOf(s.premiereDate);
  const last = episodes.map((e) => yearOf(e.airDate)).filter(Boolean).sort().at(-1);
  const status = s.status?.toLowerCase().trim();
  const word = !status ? null : status === "ended" ? tv("showStatus.ended") : status === "continuing" || status === "returning series" ? tv("showStatus.continuing") : status.startsWith("cancel") ? t("canceled") : s.status;
  const many = (s.seasonCount ?? s.seasons.length) > 1;
  const count = episodes.length || s.episodeCount || 0;
  return (
    <SceneFacts
      items={[
        first && last && last > first ? `${first}–${last}` : first,
        count > 0 && [many && tw("seasons", { count: s.seasonCount ?? s.seasons.length }), tw("episodes", { count })].filter(Boolean).join(" · "),
        s.genres.length > 0 && <Genres genres={s.genres} href={(g) => filterHref(s, "genres", g)} />,
        s.officialRating,
        word,
        s.communityRating ? <Score value={s.communityRating} /> : null,
      ]}
    />
  );
}
