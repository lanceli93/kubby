"use client";

import { useLocale, useTranslations } from "next-intl";
import type { BookLabels, BookPerson } from "./types";

export function useBookLabels(person: BookPerson, count: number): BookLabels {
  const t = useTranslations("book");
  const locale = useLocale();
  // Dates come as YYYY-MM-DD; read them as plain calendar dates, not UTC instants.
  const d = person.birthDate?.match(/^(\d{4})-(\d{2})-(\d{2})/);
  const birthDate = d
    ? new Intl.DateTimeFormat(locale, { year: "numeric", month: "long", day: "numeric" }).format(new Date(+d[1], +d[2] - 1, +d[3]))
    : null;
  return {
    photos: t("photoCount", { count }),
    born: t("born"),
    work: t("work"),
    works: t("works"),
    rating: person.personalRating != null ? t("rating", { value: person.personalRating }) : "",
    birthDate,
  };
}
