"use client";

import type { ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";
import { SceneLink } from "@/liquid/scene";
import styles from "./person.module.css";

/** What is known about someone, films or TV. Fields that are missing leave no line behind. */
export interface Bio {
  type: string;
  birthDate?: string | null;
  birthYear?: number | null;
  placeOfBirth?: string | null;
  deathDate?: string | null;
  height?: number | null;
  weight?: number | null;
  measurements?: string | null;
  cupSize?: string | null;
  whr?: number | null;
  tmdbId?: string | null;
  imdbId?: string | null;
}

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

/** The line under the name, and the rows below it. `titles` links to everything they are in. */
export function useBio(person: Bio | null, titles: ReactNode): { facts: ReactNode[]; rows: { label: string; value: ReactNode }[] } {
  const t = useTranslations("person");
  const tm = useTranslations("movies");
  const tw = useTranslations("wall");
  const locale = useLocale();
  if (!person) return { facts: [], rows: [] };
  const born = parseDay(person.birthDate);
  const died = parseDay(person.deathDate);
  const day = (d: Date) => new Intl.DateTimeFormat(locale === "zh" ? "zh-CN" : locale, { year: "numeric", month: "long", day: "numeric" }).format(d);
  const years = age(born, person.birthYear, died ?? new Date());
  const type = person.type?.toLowerCase();
  const birthText = born ? day(born) : (person.birthDate ?? person.birthYear ?? null);
  return {
    facts: [
      type && tw.has(`role.${type}`) ? tw(`role.${type}`) : person.type,
      years != null && years >= 0 && years < 130 ? (died || person.deathDate ? t("agedYears", { age: years }) : t("ageYearsOld", { age: years })) : null,
      titles,
    ],
    rows: [
      birthText ? { label: t("born"), value: [birthText, person.placeOfBirth].filter(Boolean).join(locale === "zh" ? "，" : ", ") } : { label: t("birthPlace"), value: person.placeOfBirth },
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
    ],
  };
}
