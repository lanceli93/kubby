import Link from "next/link";
import { useTranslations } from "next-intl";
import styles from "./music.module.css";

export function Missing({ text, onRetry, back }: { text: string; onRetry: (() => void) | null; back: string }) {
  const t = useTranslations("musicPages");
  return (
    <div className={styles.missing}>
      <h1>{text}</h1>
      {onRetry ? <button type="button" className="focus-ring" onClick={onRetry}>{t("retry")}</button> : <Link href={back} className="focus-ring">{t("toMusic")}</Link>}
    </div>
  );
}
