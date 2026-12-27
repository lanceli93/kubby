"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import styles from "./scene.module.css";

interface Props {
  children: string;
  /** Lines while closed; by default fewer in shorter windows. */
  lines?: number;
  /** CSS height once open; by default whatever the column has left. */
  maxHeight?: string;
  className?: string;
}

/** Overview: a few lines, and all of it (scrolling in place) on request. */
export function SceneText({ children: text, lines, maxHeight, className }: Props) {
  const t = useTranslations("scene");
  const box = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [long, setLong] = useState(false);
  const [seen, setSeen] = useState(text);
  if (seen !== text) {
    setSeen(text);
    setOpen(false);
  }

  useEffect(() => {
    const el = box.current;
    if (!el || open) return;
    const check = () => setLong(el.scrollHeight > el.clientHeight + 4);
    check();
    const ro = new ResizeObserver(check);
    ro.observe(el);
    return () => ro.disconnect();
  }, [open, text]);

  return (
    <div className={cn(styles.text, className)} style={{ "--sc-lines": lines, maxHeight: open ? maxHeight : undefined } as CSSProperties} data-open={open || undefined} data-long={long || undefined}>
      <div ref={box} data-own-scroll className={styles.words} tabIndex={open ? 0 : undefined}>
        {text}
      </div>
      {(long || open) && (
        <button type="button" className={cn(styles.more, "focus-ring")} aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? t("less") : t("more")}
        </button>
      )}
    </div>
  );
}
