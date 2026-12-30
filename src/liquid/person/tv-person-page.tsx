"use client";

import { useCallback, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import { ChevronLeft, ChevronRight, Expand, Heart } from "lucide-react";
import { resolveImageSrc } from "@/lib/image-utils";
import { useErrorToast } from "@/components/shared/use-error-toast";
import { useIsMobile } from "@/hooks/use-mobile";
import { useUserPreferences } from "@/hooks/use-user-preferences";
import { GlassButton } from "@/liquid/glass";
import {
  PosterStrip, SceneControls, SceneFacts, SceneFoot, SceneFrame, SceneLead, SceneLink, SceneRating, SceneRows, SceneSide, SceneTabs, SceneText, SceneTitle, SceneTool, SceneTools,
  type StripEntry,
} from "@/liquid/scene";
import { sceneOf, useLiquidStage, useStageScene } from "@/liquid/stage/liquid-stage";
import { TV } from "@/liquid/wall/domain";
import { toItem } from "@/liquid/wall/items";
import { useItemText } from "@/liquid/wall/use-item-text";
import { useBio } from "./bio";
import { PhotoLightbox } from "./photo-lightbox";
import { usePerson, usePersonKeys, usePersonNeighbours, usePersonUserData } from "./use-person";
import styles from "./person.module.css";

const StarRatingDialog = dynamic(() => import("@/components/movie/star-rating-dialog").then((m) => m.StarRatingDialog), { ssr: false });

/** Someone from a show. The TV area keeps no photos of its own for them, and nothing can be edited. */
export function TvPersonPage({ id }: { id: string }) {
  const t = useTranslations("person");
  const tm = useTranslations("movies");
  const tw = useTranslations("wall");
  const ts = useTranslations("scene");
  const tv = useTranslations("show");
  const tMeta = useTranslations("metadata");
  const phone = useIsMobile();
  const { data: prefs } = useUserPreferences();
  const { showError, errorToast } = useErrorToast();
  const { person, partial, missing, failed, retry } = usePerson("tvPerson", id);
  const mine = usePersonUserData("tvPerson", id, () => showError(tMeta("saveFailed")));
  const { prev, next, go } = usePersonNeighbours("tvPerson", id);
  const { back, open: openScene } = useLiquidStage();
  const text = useItemText(TV);

  const [rating, setRating] = useState(false);
  const [bare, setBare] = useState(false);
  const [portrait, setPortrait] = useState(false);
  const endBare = useCallback(() => setBare(false), []);
  usePersonKeys(back, go);

  const fx = prefs?.showTierEffects !== false;
  const rated = person?.userData?.personalRating ?? null;
  const favorite = !!person?.userData?.isFavorite;
  const still = person?.fanartPath ?? null;
  useStageScene(
    person && !partial
      ? { id, kind: "tvPerson", still, poster: person.photoPath ?? null, blur: person.photoBlur, rating: fx ? rated : null, scrim: phone ? "bottom" : "left" }
      : null,
  );

  const shows = useMemo(() => person?.titles ?? [], [person]);
  const all = `/tv?personId=${id}`;
  const { facts, rows } = useBio(person, shows.length ? <SceneLink key="shows" href={all}>{text.films(shows.length)}</SceneLink> : null);
  const items = useMemo(() => shows.map((movie) => toItem({ kind: "show", section: "grid", movie }, text, prefs)), [shows, text, prefs]);
  const entries = useMemo<StripEntry[]>(
    () => shows.map((s, i) => ({
      item: items[i], href: `/tv/${s.id}`, label: [s.title, s.year, s.role].filter(Boolean).join(", "),
      // the small posters on desktop carry the title themselves
      caption: phone ? [s.title, [s.year, s.role].filter(Boolean).join(" · ")] : [s.year, s.role || s.title],
    })),
    [shows, items, phone],
  );

  if (missing || (failed && !person))
    return (
      <div className={styles.missing}>
        <p>{missing ? t("notFound") : tw("failed")}</p>
        <GlassButton label={missing ? ts("back") : tw("retry")} onClick={missing ? back : retry}>
          {missing ? ts("back") : tw("retry")}
        </GlassButton>
      </div>
    );
  if (!person) return null;

  return (
    <>
      <SceneFrame id={id} bare={bare} onBareEnd={endBare} fallback={still ?? person.photoPath}>
        <SceneLead>
          <SceneTitle id={id} rating={fx ? rated : null}>{person.name}</SceneTitle>
          <SceneFacts items={facts} />
          <SceneTools>
            <SceneRating value={rated} onClick={() => setRating(true)} />
            <SceneTool
              icon={<Heart className={favorite ? "fill-red-400 text-red-400" : ""} />} label={favorite ? tw("unfavorite") : tm("favorite")} active={favorite}
              onClick={() => mine.mutate({ isFavorite: !favorite })}
            />
            {still && <SceneTool icon={<Expand />} label={ts("viewStill")} onClick={() => setBare(true)} />}
          </SceneTools>
          {person.overview && <SceneText>{person.overview}</SceneText>}
          <SceneRows rows={rows} />
        </SceneLead>

        {person.photoPath && (
          <SceneSide className={styles.side}>
            <button type="button" className={`${styles.portrait} focus-ring`} aria-label={t("viewPortrait")} onClick={() => setPortrait(true)}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={resolveImageSrc(person.photoPath, 640)} alt={person.name} draggable={false} />
            </button>
          </SceneSide>
        )}

        <SceneFoot>
          <SceneTabs className={styles.heading}>
            <h2>{tv("shows")}{shows.length > 0 && <small className={styles.count}>{shows.length}</small>}</h2>
            {shows.length > 0 && <SceneLink href={all}>{t("viewAll")}</SceneLink>}
          </SceneTabs>
          <PosterStrip className={styles.strip} label={tv("shows")} entries={entries} onOpen={(i, el) => openScene({ ...sceneOf(items[i]), scrim: phone ? "bottom" : "left" }, el)} />
        </SceneFoot>

        {(prev || next) && (
          <SceneControls className={styles.steps}>
            <GlassButton layer="stage" group="step" icon={<ChevronLeft />} label={prev?.title ?? ts("previous")} disabled={!prev} onClick={() => go(-1)} />
            <GlassButton layer="stage" group="step" icon={<ChevronRight />} label={next?.title ?? ts("next")} disabled={!next} onClick={() => go(1)} />
          </SceneControls>
        )}
      </SceneFrame>

      {portrait && person.photoPath && <PhotoLightbox images={[{ path: person.photoPath }]} index={0} name={person.name} onIndex={() => {}} onClose={() => setPortrait(false)} />}
      {rating && (
        <StarRatingDialog
          open onOpenChange={(o) => !o && setRating(false)} value={rated} onSave={(personalRating, dimensionRatings) => mine.mutate({ personalRating, dimensionRatings })}
          dimensions={prefs?.personRatingDimensions ?? []} dimensionRatings={person.userData?.dimensionRatings} dimensionWeights={prefs?.personDimensionWeights} showTier
        />
      )}
      {errorToast}
    </>
  );
}
