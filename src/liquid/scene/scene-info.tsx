"use client";

import type { ComponentPropsWithRef, ReactNode } from "react";
import Link from "next/link";
import { Star } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { getTier, getTierColor } from "@/lib/tier";
import styles from "./scene.module.css";

/** One bold line under the title. Empty entries are dropped. */
export function SceneFacts({ items }: { items: ReactNode[] }) {
  const list = items.filter((i) => i !== null && i !== undefined && i !== false && i !== "");
  if (!list.length) return null;
  return (
    <div className={styles.facts}>
      {list.map((i, k) => (
        <span key={k}>{i}</span>
      ))}
    </div>
  );
}

/** Label and value lines: director, cast; born, body. */
export function SceneRows({ rows }: { rows: { label: string; value: ReactNode }[] }) {
  const list = rows.filter((r) => r.value !== null && r.value !== undefined && r.value !== false && r.value !== "");
  if (!list.length) return null;
  return (
    <dl className={styles.rows}>
      {list.map((r) => (
        <div key={r.label}>
          <dt>{r.label}</dt>
          <dd>{r.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Rating and small actions, drawn as ink rather than as glass. */
export function SceneTools({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn(styles.tools, className)}>{children}</div>;
}

interface ToolProps extends ComponentPropsWithRef<"button"> {
  icon: ReactNode;
  label: string;
  active?: boolean;
}

export function SceneTool({ icon, label, active, className, ...rest }: ToolProps) {
  return (
    <button type="button" title={label} aria-label={label} aria-pressed={active} className={cn(styles.tool, "focus-ring", className)} {...rest}>
      {icon}
    </button>
  );
}

/** My rating with its tier; opens the rating dialog. */
export function SceneRating({ value, onClick, tier = true }: { value: number | null | undefined; onClick: () => void; tier?: boolean }) {
  const t = useTranslations("scene");
  const rated = value != null && value > 0;
  const name = rated ? getTier(value) : null;
  return (
    <button type="button" onClick={onClick} className={cn(styles.rating, "focus-ring")} aria-label={rated ? t("editRating", { value: value.toFixed(1) }) : t("rate")}>
      <Star className={rated ? "fill-current" : ""} />
      {rated ? (
        <>
          <b>{value.toFixed(1)}</b>
          {tier && <i className={getTierColor(name!)}>{name}</i>}
        </>
      ) : (
        <span>{t("rate")}</span>
      )}
    </button>
  );
}

/** Quiet text link next to the tabs or in the rows. */
export function SceneLink({ href, external, className, ...rest }: ComponentPropsWithRef<"a"> & { href: string; external?: boolean }) {
  const c = cn(styles.link, "focus-ring", className);
  return external ? <a href={href} target="_blank" rel="noopener noreferrer" className={c} {...rest} /> : <Link href={href} className={c} {...rest} />;
}
