"use client";

import { useTranslations } from "next-intl";
import { SceneLink, SceneRows } from "@/liquid/scene";
import { KINDS } from "../domains";
import type { PersonKind } from "../wall/items";
import type { Movie } from "./types";
import type { Reason } from "./use-related";
import styles from "./detail.module.css";

const LEAD_CAST = 4;

/** Director and lead cast. `kind` says whose people they are. */
export function Credits({ title: m, kind, partial }: { title: Pick<Movie, "directors" | "cast">; kind: PersonKind; partial: boolean }) {
  const tm = useTranslations("movies");
  const t = useTranslations("detail");
  // the lines are kept free until the names arrive, so nothing jumps
  if (partial) return <SceneRows rows={[...(kind === "person" ? [tm("director")] : []), t("starring")].map((label) => ({ label, value: "\u00a0" }))} />;
  const names = (l: { id: string; name: string }[]) =>
    l.length > 0 && (
      <span className={styles.credit}>
        {l.map((p, i) => <span key={p.id}>{i > 0 && t("comma")}<SceneLink href={`${KINDS[kind].page}/${p.id}`}>{p.name}</SceneLink></span>)}
      </span>
    );
  return <SceneRows rows={[{ label: tm("director"), value: names(m.directors.slice(0, 3)) }, { label: t("starring"), value: names(m.cast.slice(0, LEAD_CAST)) }]} />;
}

/** Under a portrait. The role may be cut short, the age never. */
export function Role({ role, age }: { role?: string | null; age?: number | null }) {
  const t = useTranslations("detail");
  return (
    <span className={styles.part}>
      {role && <span>{role}</span>}
      {age != null && <b>{t("age", { age })}</b>}
    </span>
  );
}

/** Under a related poster: what it has in common. */
export function Why({ why, year }: { why: Reason; year?: number | null }) {
  const t = useTranslations("detail");
  const text = why.kind === "director" ? t("sameDirector") : why.kind === "new" ? t("recentlyAdded") : why.name;
  return <span className={styles.part}>{year && <b>{year}</b>}<span>{text}</span></span>;
}

/** Genres as links to a wall, on the line of facts. */
export function Genres({ genres, href }: { genres: string[]; href: (genre: string) => string }) {
  return (
    <span className={styles.genres}>
      {genres.map((g, i) => (
        <span key={g}>{i > 0 && " / "}<SceneLink href={href(g)}>{g}</SceneLink></span>
      ))}
    </span>
  );
}

/** Public score. */
export const Score = ({ value }: { value: number }) => <span className={styles.tmdb}><small>TMDB</small> {value.toFixed(1)}</span>;
