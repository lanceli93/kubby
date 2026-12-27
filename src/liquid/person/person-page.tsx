"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Expand, Heart, ImageIcon, Images, MoreHorizontal, Pencil, Trash2, Upload } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { resolveImageSrc } from "@/lib/image-utils";
import { useErrorToast } from "@/components/shared/use-error-toast";
import { useIsAdmin } from "@/hooks/use-is-admin";
import { useIsMobile } from "@/hooks/use-mobile";
import { useUserPreferences } from "@/hooks/use-user-preferences";
import { BookCover, PhotoBook, type BookPerson } from "@/liquid/book";
import { GlassButton, GlassSegmented } from "@/liquid/glass";
import {
  PosterStrip, SceneControls, SceneFacts, SceneFoot, SceneFrame, SceneLead, SceneLink, SceneRating, SceneRows, SceneSide, SceneTabs, SceneText, SceneTitle, SceneTool, SceneTools,
  overlayOpen, type StripEntry,
} from "@/liquid/scene";
import { useLiquidStage, useStageScene } from "@/liquid/stage/liquid-stage";
import { toItem, type ItemText } from "@/liquid/wall/items";
import { DeletePersonDialog } from "./delete-person";
import { PhotoLightbox } from "./photo-lightbox";
import { useGallery } from "./use-gallery";
import { usePerson, usePersonNeighbours, usePersonUserData } from "./use-person";
import styles from "./person.module.css";

const PersonMetadataEditor = dynamic(() => import("@/components/people/person-metadata-editor").then((m) => m.PersonMetadataEditor), { ssr: false });
const ImageEditorDialog = dynamic(() => import("@/components/shared/image-editor-dialog").then((m) => m.ImageEditorDialog), { ssr: false });
const StarRatingDialog = dynamic(() => import("@/components/movie/star-rating-dialog").then((m) => m.StarRatingDialog), { ssr: false });
const GalleryManager = dynamic(() => import("./gallery-manager").then((m) => m.GalleryManager), { ssr: false });

type Panel = "metadata" | "images" | "rating" | "delete" | "gallery";
type Tab = "films" | "photos";

/** YYYY-MM-DD as a plain calendar date (not a UTC instant). */
const parseDay = (s?: string | null) => {
  const m = s?.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null;
};
function age(birth: Date | null, birthYear: number | null | undefined, until: Date): number | null {
  if (!birth) return birthYear ? until.getFullYear() - birthYear : null;
  const before = until.getMonth() < birth.getMonth() || (until.getMonth() === birth.getMonth() && until.getDate() < birth.getDate());
  return until.getFullYear() - birth.getFullYear() - (before ? 1 : 0);
}

export function PersonPage({ id }: { id: string }) {
  const t = useTranslations("person");
  const tm = useTranslations("movies");
  const tw = useTranslations("wall");
  const ts = useTranslations("scene");
  const tMeta = useTranslations("metadata");
  const locale = useLocale();
  const router = useRouter();
  const client = useQueryClient();
  const admin = useIsAdmin();
  const phone = useIsMobile();
  const { data: prefs } = useUserPreferences();
  const { showError, errorToast } = useErrorToast();
  const { person, partial, missing, failed, retry } = usePerson(id);
  const gallery = useGallery(id, showError);
  const mine = usePersonUserData(id, () => showError(tMeta("saveFailed")));
  const { prev, next, go } = usePersonNeighbours(id);
  const stage = useLiquidStage();
  const { back, open: openScene } = stage;

  const [panel, setPanel] = useState<Panel | null>(null);
  const [tab, setTab] = useState<Tab>("films");
  const [bare, setBare] = useState(false);
  const [bookOpen, setBookOpen] = useState(false);
  const [photo, setPhoto] = useState<number | null>(null);
  const [portrait, setPortrait] = useState(false);

  const fx = prefs?.showTierEffects !== false;
  const rating = person?.userData?.personalRating ?? null;
  const favorite = !!person?.userData?.isFavorite;
  const still = person?.fanartPath ?? null;
  const { photos } = gallery;

  useStageScene(
    person && !partial
      ? { id, kind: "person", still, poster: person.photoPath ?? null, blur: person.photoBlur, rating: fx ? rating : null, scrim: phone ? "bottom" : "left" }
      : null,
  );

  // ── words
  const born = parseDay(person?.birthDate);
  const died = parseDay(person?.deathDate);
  const day = (d: Date) => new Intl.DateTimeFormat(locale === "zh" ? "zh-CN" : locale, { year: "numeric", month: "long", day: "numeric" }).format(d);
  const years = person ? age(born, person.birthYear, died ?? new Date()) : null;
  const comma = locale === "zh" ? "，" : ", ";
  const films = useMemo(() => person?.movies ?? [], [person]);
  const type = person?.type?.toLowerCase();
  const role = type && tw.has(`role.${type}`) ? tw(`role.${type}`) : person?.type;

  const facts = person
    ? [
        role,
        years != null && years >= 0 && years < 130 ? (died || person.deathDate ? t("agedYears", { age: years }) : t("ageYearsOld", { age: years })) : null,
        films.length ? <SceneLink key="films" href={`/movies?personId=${id}`}>{tw("films", { count: films.length })}</SceneLink> : null,
      ]
    : [];
  const birthText = born ? day(born) : (person?.birthDate ?? person?.birthYear ?? null);
  const rows = person
    ? [
        birthText ? { label: t("born"), value: [birthText, person.placeOfBirth].filter(Boolean).join(comma) } : { label: t("birthPlace"), value: person.placeOfBirth },
        { label: t("died"), value: died ? day(died) : person.deathDate },
        person.height
          ? { label: t("height"), value: [`${person.height} cm`, person.weight ? `${person.weight} kg` : null].filter(Boolean).join(" / ") }
          : { label: t("weight"), value: person.weight ? `${person.weight} kg` : null },
        {
          label: t("measurements"),
          value: [person.measurements, person.cupSize ? `${t("cupSize")} ${person.cupSize}` : null, person.whr ? `${t("whr")} ${person.whr.toFixed(2)}` : null].filter(Boolean).join(" / "),
        },
        {
          label: tm("links"),
          value:
            person.imdbId || person.tmdbId ? (
              <span className={styles.links}>
                {person.imdbId && <SceneLink external href={`https://www.imdb.com/name/${person.imdbId}`}>IMDb</SceneLink>}
                {person.tmdbId && <SceneLink external href={`https://www.themoviedb.org/person/${person.tmdbId}`}>TMDB</SceneLink>}
              </span>
            ) : null,
        },
      ]
    : [];

  // ── films and photos under the tabs
  const text = useMemo<ItemText>(
    () => ({
      locale, mine: tw("mine"),
      minutes: (n) => tw("minutes", { count: n }), left: (n) => tw("minutesLeft", { count: n }), films: (n) => tw("films", { count: n }), age: (n) => tw("atAge", { age: n }),
    }),
    [locale, tw],
  );
  const filmEntries = useMemo<StripEntry[]>(
    () =>
      films.map((f) => {
        const facts = [f.year ? String(f.year) : null, f.ageAtRelease != null ? t("ageShort", { age: f.ageAtRelease }) : null];
        const [a, b]: [React.ReactNode, React.ReactNode] = phone
          ? [f.title, [facts[0], f.role ?? facts[1]].filter(Boolean).join(" · ")]
          : [<span key="y" className={styles.year}>{facts[0]}<i>{facts[1]}</i></span>, f.role || f.title];
        return {
          item: toItem({ kind: "movie", section: "grid", movie: f }, text, prefs),
          href: `/movies/${f.id}`,
          label: [f.title, facts[0], f.role, facts[1]].filter(Boolean).join(comma),
          caption: [a, b],
        };
      }),
    [films, text, prefs, phone, t, comma],
  );
  const photoEntries = useMemo<StripEntry[]>(
    () =>
      photos.map((p, i) => ({
        item: { key: `g:${p.filename}`, id: p.path, kind: "person", title: "", poster: p.path, blur: null, still: null, rating: null,
          rows: [[{ text: `${i + 1} / ${photos.length}`, size: 13, weight: 560, ink: 0.86, glow: 0 }]], version: `${p.path}|${i}/${photos.length}` },
        label: t("photoOf", { name: person?.name ?? "", index: i + 1 }),
      })),
    [photos, person?.name, t],
  );
  const tabs = [
    ...(films.length || partial ? [{ value: "films" as const, label: <>{t("filmography")}{films.length ? <small className={styles.count}>{films.length}</small> : null}</> }] : []),
    { value: "photos" as const, label: <>{t("photoTab")}{photos.length ? <small className={styles.count}>{photos.length}</small> : null}</> },
  ];
  const shownTab: Tab = tabs.some((x) => x.value === tab) ? tab : "photos";

  const book = useMemo<BookPerson | null>(() => {
    if (!person) return null;
    const seen = new Set<string>();
    const works = person.movies.filter((m) => {
      const k = `${m.title}|${m.year ?? ""}`;
      return !seen.has(k) && !!seen.add(k);
    });
    return {
      id, name: person.name, birthDate: person.birthDate, birthYear: person.birthYear, placeOfBirth: person.placeOfBirth,
      personalRating: person.userData?.personalRating, photoPath: person.photoPath, works: works.map((m) => ({ title: m.title, year: m.year })),
    };
  }, [id, person]);

  const openFilm = useCallback(
    (i: number, el: HTMLElement) => {
      const f = films[i];
      openScene({ id: f.id, kind: "movie", still: f.fanartPath ?? null, poster: f.posterPath ?? null, blur: f.posterBlur, rating: fx ? f.personalRating : null, scrim: phone ? "bottom" : "left" }, el);
    },
    [films, openScene, fx, phone],
  );

  // ── keyboard
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || overlayOpen()) return;
      if ((e.target as HTMLElement).closest?.("input, textarea, select, [contenteditable]")) return;
      if (e.key === "Escape") back();
      else if (e.key === "ArrowRight") go(1);
      else if (e.key === "ArrowLeft") go(-1);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [back, go]);

  const endBare = useCallback(() => setBare(false), []);
  const close = (o: boolean) => {
    if (!o) setPanel(null);
  };

  if (missing || (failed && !person))
    return (
      <div className={styles.missing}>
        <p>{missing ? t("notFound") : tw("failed")}</p>
        <GlassButton label={missing ? ts("back") : tw("retry")} onClick={missing ? back : retry}>
          {missing ? ts("back") : tw("retry")}
        </GlassButton>
      </div>
    );
  if (!person || !book) return null;

  const hasBook = photos.length > 0;
  return (
    <>
      <SceneFrame id={id} bare={bare} onBareEnd={endBare} fallback={still ?? person.photoPath}>
        <SceneLead>
          <SceneTitle id={id} rating={fx ? rating : null}>{person.name}</SceneTitle>
          <SceneFacts items={facts} />
          <SceneTools>
            <SceneRating value={rating} onClick={() => setPanel("rating")} />
            <SceneTool
              icon={<Heart className={favorite ? "fill-red-400 text-red-400" : ""} />}
              label={favorite ? tw("unfavorite") : tm("favorite")}
              active={favorite}
              onClick={() => mine.mutate({ isFavorite: !favorite })}
            />
            {still && <SceneTool icon={<Expand />} label={ts("viewStill")} onClick={() => setBare(true)} />}
            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <SceneTool icon={<MoreHorizontal />} label={ts("moreActions")} />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-48">
                <DropdownMenuItem onClick={() => setPanel("gallery")}>
                  <Images className="h-4 w-4" />
                  {t("managePhotos")}
                </DropdownMenuItem>
                {admin && (
                  <>
                    <DropdownMenuItem onClick={() => setPanel("metadata")}>
                      <Pencil className="h-4 w-4" />
                      {tMeta("editMetadata")}
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => setPanel("images")}>
                      <ImageIcon className="h-4 w-4" />
                      {tMeta("editImages")}
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem variant="destructive" onClick={() => setPanel("delete")}>
                      <Trash2 className="h-4 w-4" />
                      {t("deletePerson")}
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </SceneTools>
          {person.overview && <SceneText>{person.overview}</SceneText>}
          <SceneRows rows={rows} />
        </SceneLead>

        <SceneSide className={styles.side}>
          {hasBook ? (
            <div className={styles.book}>
              <BookCover person={book} images={photos} onOpen={() => setBookOpen(true)} />
            </div>
          ) : (
            !gallery.loading && !partial && person.photoPath && (
              <button type="button" className={`${styles.portrait} focus-ring`} aria-label={t("viewPortrait")} onClick={() => setPortrait(true)}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={resolveImageSrc(person.photoPath, 640)} alt={person.name} draggable={false} />
              </button>
            )
          )}
        </SceneSide>

        <SceneFoot>
          <SceneTabs>
            <GlassSegmented<Tab> layer="stage" size="sm" label={person.name} value={shownTab} onChange={setTab} items={tabs} />
            {shownTab === "films" && films.length > 0 && <SceneLink href={`/movies?personId=${id}`}>{t("viewAll")}</SceneLink>}
            {shownTab === "photos" && hasBook && (
              <button type="button" className={`${styles.manage} focus-ring`} onClick={() => setPanel("gallery")}>{t("managePhotos")}</button>
            )}
          </SceneTabs>
          {shownTab === "films" ? (
            <PosterStrip key="films" className={styles.strip} label={t("filmography")} entries={filmEntries} onOpen={openFilm} />
          ) : hasBook ? (
            <PosterStrip key="photos" className={styles.strip} label={t("photos")} entries={photoEntries} onOpen={(i) => setPhoto(i)} />
          ) : (
            !gallery.loading && (
              <div className={styles.empty}>
                <p>{t("noPhotosHint")}</p>
                <GlassButton layer="stage" size="sm" icon={<Upload />} label={t("addPhotos")} onClick={() => setPanel("gallery")}>{t("addPhotos")}</GlassButton>
              </div>
            )
          )}
        </SceneFoot>

        {(prev || next) && (
          <SceneControls className={styles.steps}>
            <GlassButton layer="stage" group="step" icon={<ChevronLeft />} label={prev?.title ?? ts("previous")} disabled={!prev} onClick={() => go(-1)} />
            <GlassButton layer="stage" group="step" icon={<ChevronRight />} label={next?.title ?? ts("next")} disabled={!next} onClick={() => go(1)} />
          </SceneControls>
        )}
      </SceneFrame>

      {bookOpen && hasBook && <PhotoBook person={book} images={photos} onClose={() => setBookOpen(false)} />}
      {photo != null && photos[photo] && <PhotoLightbox images={photos} index={photo} name={person.name} onIndex={setPhoto} onClose={() => setPhoto(null)} />}
      {portrait && person.photoPath && <PhotoLightbox images={[{ path: person.photoPath }]} index={0} name={person.name} onIndex={() => {}} onClose={() => setPortrait(false)} />}

      {panel === "gallery" && <GalleryManager gallery={gallery} name={person.name} admin={admin} onClose={() => setPanel(null)} />}
      {panel === "rating" && (
        <StarRatingDialog
          open
          onOpenChange={close}
          value={rating}
          onSave={(personalRating, dimensionRatings) => mine.mutate({ personalRating, dimensionRatings })}
          dimensions={prefs?.personRatingDimensions ?? []}
          dimensionRatings={person.userData?.dimensionRatings}
          dimensionWeights={prefs?.personDimensionWeights}
          showTier
        />
      )}
      {admin && panel === "metadata" && <PersonMetadataEditor personId={id} open onOpenChange={close} />}
      {admin && panel === "images" && <ImageEditorDialog open onOpenChange={close} entityType="person" entityId={id} entityName={person.name} />}
      {admin && panel === "delete" && (
        <DeletePersonDialog
          id={id}
          name={person.name}
          onClose={() => setPanel(null)}
          onError={() => showError(tMeta("deleteFailed"))}
          onDeleted={() => {
            void client.invalidateQueries({ queryKey: ["people"] });
            void client.invalidateQueries({ queryKey: ["movies"] });
            router.push("/");
          }}
        />
      )}
      {errorToast}
    </>
  );
}
