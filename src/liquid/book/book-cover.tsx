"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { resolveImageSrc } from "@/lib/image-utils";
import styles from "./book.module.css";
import { acquire, registerCover, type Hold } from "./session";
import type { BookImage, BookPerson } from "./types";
import { useBookLabels } from "./use-labels";

/** COVER_ASPECT in engine.ts, repeated so the page does not pull in three.js. */
const ASPECT = 0.7665;

interface Props {
  person: BookPerson;
  images: BookImage[];
  onOpen: () => void;
  className?: string;
}

/**
 * A closed book lying on the page. It is a picture taken once by the same
 * renderer that later opens it; WebGL only exists while the pointer is over it.
 * Width comes from the parent; the book keeps its own proportions.
 */
export function BookCover({ person, images, onOpen, className }: Props) {
  const t = useTranslations("book");
  const labels = useBookLabels(person, images.length);
  const button = useRef<HTMLButtonElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const control = useRef<{ enter(): void; leave(): void } | null>(null);
  const [shot, setShot] = useState(false);
  const latest = useRef({ person, images, labels });
  useEffect(() => {
    latest.current = { person, images, labels };
  });

  const key = `${person.id}|${person.name}|${person.altName ?? ""}|${images.length}|${images[0]?.path ?? ""}`;
  useEffect(() => {
    const el = button.current;
    const cv = canvas.current;
    if (!el || !cv || !latest.current.images.length) return;
    let alive = true;
    let hold: Hold | null = null;
    let over = false;
    let letGo: ReturnType<typeof setTimeout> | null = null;

    const handle = {
      canvas: cv,
      rect: () => {
        const r = el.getBoundingClientRect();
        return { x: r.x, y: r.y, w: r.width, h: r.height };
      },
      show: (on: boolean) => {
        cv.style.visibility = on ? "" : "hidden";
      },
    };
    const unregister = registerCover(person.id, handle);

    let taking: Promise<void> | null = null;
    /** Make sure there is an engine and that it has painted the cover. */
    const take = () =>
      (taking ??= (async () => {
        try {
          const l = latest.current;
          const h = await acquire(l.person, l.images, l.labels);
          if (!alive) { h.release(); return; }
          hold = h;
          h.engine.attachCover(handle);
          await h.engine.ready;
          await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
          if (alive) setShot(true);
        } catch {
          /* no WebGL: the plain cover stays */
        }
      })());
    const drop = (ms: number) => {
      if (letGo) clearTimeout(letGo);
      letGo = setTimeout(() => {
        if (over) return;
        hold?.release();
        hold = null;
        taking = null;
      }, ms);
    };
    control.current = {
      enter() {
        over = true;
        void take().then(() => hold?.engine.hover(over));
      },
      leave() {
        over = false;
        hold?.engine.hover(false);
        drop(1200);
      },
    };

    // First picture once the page has settled down.
    const start = () => { if (alive) void take().then(() => drop(400)); };
    const idle = typeof requestIdleCallback === "function" ? requestIdleCallback(start, { timeout: 1200 }) : setTimeout(start, 300);

    let width = el.clientWidth;
    let redraw: ReturnType<typeof setTimeout> | null = null;
    const ro = new ResizeObserver(() => {
      if (Math.abs(el.clientWidth - width) < 1) return;
      width = el.clientWidth;
      if (redraw) clearTimeout(redraw);
      redraw = setTimeout(() => {
        void take().then(() => { hold?.engine.attachCover(handle); drop(400); });
      }, 160);
    });
    ro.observe(el);

    return () => {
      alive = false;
      control.current = null;
      if (typeof cancelIdleCallback === "function") cancelIdleCallback(idle as number);
      else clearTimeout(idle as ReturnType<typeof setTimeout>);
      if (letGo) clearTimeout(letGo);
      if (redraw) clearTimeout(redraw);
      ro.disconnect();
      unregister();
      hold?.engine.hover(false);
      hold?.release();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` stands for person + images
  }, [key]);

  const face = images[0];
  return (
    <button
      ref={button}
      type="button"
      className={cn(styles.cover, className)}
      style={{ aspectRatio: ASPECT }}
      aria-label={t("open", { name: person.name, count: images.length })}
      onPointerEnter={() => control.current?.enter()}
      onPointerLeave={() => control.current?.leave()}
      onFocus={(e) => e.currentTarget.matches(":focus-visible") && control.current?.enter()}
      onBlur={() => control.current?.leave()}
      onClick={onOpen}
    >
      <span className={styles.plain} data-off={shot || undefined}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {face && <img src={resolveImageSrc(face.path, 320)} alt="" draggable={false} />}
        <b>{person.name}</b>
      </span>
      <canvas
        ref={canvas}
        aria-hidden
        className={styles.snapshot}
        data-on={shot || undefined}
      />
    </button>
  );
}
