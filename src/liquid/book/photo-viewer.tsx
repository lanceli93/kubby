"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { Glass } from "@/liquid/glass";
import { resolveImageSrc } from "@/lib/image-utils";
import styles from "./book.module.css";
import type { BookImage, PxRect } from "./types";
import { clamp, prefersReducedMotion } from "./util";

interface Props {
  images: BookImage[];
  index: number;
  name: string;
  onIndex: (i: number) => void;
  onClose: () => void;
  /** Where a photo is printed on screen, to grow out of and shrink back into. */
  origin?: (i: number) => { seen: PxRect; whole: PxRect } | null;
}

const EASE = "cubic-bezier(.16,1,.3,1)";

/** One photo, whole, as large as it goes. Also the whole experience without WebGL. */
export function PhotoViewer({ images, index, name, onIndex, onClose, origin }: Props) {
  const t = useTranslations("book");
  const root = useRef<HTMLDivElement>(null);
  const shade = useRef<HTMLDivElement>(null);
  const img = useRef<HTMLImageElement>(null);
  const view = useRef({ s: 1, x: 0, y: 0 });
  const grown = useRef(false);
  const leaving = useRef(false);
  const drag = useRef<{ x: number; y: number; vx: number; vy: number; moved: boolean } | null>(null);
  const [src, setSrc] = useState<{ index: number; sharp: boolean }>({ index, sharp: false });
  if (src.index !== index) setSrc({ index, sharp: false });

  const box = useCallback((): PxRect | null => {
    const im = img.current;
    if (!im?.naturalWidth) return null;
    const a = im.naturalWidth / im.naturalHeight;
    const W = innerWidth;
    const H = innerHeight;
    const w = Math.min(W, H * a);
    return { x: (W - w) / 2, y: (H - w / a) / 2, w, h: w / a };
  }, []);

  const place = useCallback(() => {
    const im = img.current;
    const b = box();
    if (!im || !b) return;
    const v = view.current;
    im.style.width = `${b.w}px`;
    im.style.height = `${b.h}px`;
    im.style.transform = `translate(${b.x + v.x}px, ${b.y + v.y}px) scale(${v.s})`;
  }, [box]);

  /** Transform + clip that puts the full-size photo exactly over its print. */
  const printed = useCallback((i: number) => {
    const b = box();
    const o = origin?.(i);
    if (!b || !o || prefersReducedMotion()) return null;
    const s = o.whole.w / b.w;
    const c = [o.seen.y - o.whole.y, o.whole.x + o.whole.w - o.seen.x - o.seen.w, o.whole.y + o.whole.h - o.seen.y - o.seen.h, o.seen.x - o.whole.x].map((v) => `${Math.max(0, v / s)}px`);
    return { transform: `translate(${o.whole.x}px, ${o.whole.y}px) scale(${s})`, clipPath: `inset(${c.join(" ")})` };
  }, [box, origin]);

  const onLoad = useCallback(() => {
    place();
    const im = img.current;
    if (!im) return;
    if (!grown.current) {
      grown.current = true;
      const p = printed(index);
      shade.current?.animate([{ opacity: 0 }, { opacity: 0.96 }], { duration: 160, fill: "forwards", easing: "ease-out" });
      if (p) im.animate([p, { transform: im.style.transform, clipPath: "inset(0px 0px 0px 0px)" }], { duration: 280, easing: EASE });
      else im.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160 });
    }
    setSrc((s) => (s.sharp ? s : { ...s, sharp: true }));
  }, [index, place, printed]);

  const close = useCallback(() => {
    if (leaving.current) return;
    leaving.current = true;
    const im = img.current;
    const p = printed(index);
    shade.current?.animate([{ opacity: 0.96 }, { opacity: 0 }], { duration: 200, fill: "forwards", easing: "ease-in" });
    const anim = p && im
      ? im.animate([{ transform: im.style.transform, clipPath: "inset(0px 0px 0px 0px)" }, p], { duration: 230, easing: "cubic-bezier(.3,.7,.2,1)", fill: "forwards" })
      : root.current?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 140, fill: "forwards" });
    if (!anim) { onClose(); return; }
    anim.onfinish = onClose;
  }, [index, onClose, printed]);

  const go = useCallback((d: number) => {
    const i = clamp(index + d, 0, images.length - 1);
    if (i === index) return;
    view.current = { s: 1, x: 0, y: 0 };
    onIndex(i);
  }, [images.length, index, onIndex]);

  // Swap to the full file only once it has decoded, so the picture never blinks.
  useEffect(() => {
    if (!src.sharp || src.index !== index) return;
    let alive = true;
    const full = new Image();
    full.src = resolveImageSrc(images[index].path);
    full.decode().then(() => { if (alive && img.current) img.current.src = full.src; }, () => {});
    for (const n of [index + 1, index - 1]) if (images[n]) new Image().src = resolveImageSrc(images[n].path, 1600);
    return () => { alive = false; };
  }, [src, index, images]);

  useLayoutEffect(() => {
    const key = (e: KeyboardEvent) => {
      const act = { Escape: close, Enter: close, ArrowRight: () => go(1), ArrowLeft: () => go(-1), Home: () => go(-1e9), End: () => go(1e9) }[e.key];
      if (!act) return;
      if (e.key === "Enter" && e.target instanceof HTMLButtonElement) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      act();
    };
    addEventListener("keydown", key, true);
    addEventListener("resize", place);
    return () => {
      removeEventListener("keydown", key, true);
      removeEventListener("resize", place);
    };
  }, [close, go, place]);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const v = view.current;
      const b = box();
      if (!b) return;
      const s = clamp(v.s * Math.exp(-e.deltaY * 0.0016), 1, 6);
      const k = s / v.s;
      const px = e.clientX - b.x;
      const py = e.clientY - b.y;
      view.current = s === 1 ? { s: 1, x: 0, y: 0 } : { s, x: px - (px - v.x) * k, y: py - (py - v.y) * k };
      place();
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [box, place]);

  return (
    <div
      ref={root}
      className={styles.viewer}
      onPointerDown={(e) => {
        if ((e.target as HTMLElement).closest("[data-bar]")) return;
        drag.current = { x: e.clientX, y: e.clientY, vx: view.current.x, vy: view.current.y, moved: false };
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d) return;
        const dx = e.clientX - d.x;
        const dy = e.clientY - d.y;
        if (Math.hypot(dx, dy) > 6) d.moved = true;
        if (!d.moved) return;
        const v = view.current;
        view.current = v.s > 1 ? { ...v, x: d.vx + dx, y: d.vy + dy } : { s: 1, x: dx, y: 0 };
        place();
      }}
      onPointerUp={(e) => {
        const d = drag.current;
        drag.current = null;
        if (!d) return;
        if (!d.moved) { close(); return; }
        if (view.current.s > 1) return;
        const dx = e.clientX - d.x;
        view.current = { s: 1, x: 0, y: 0 };
        if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1);
        place();
      }}
      onPointerCancel={() => { drag.current = null; }}
    >
      <div ref={shade} className={styles.shade} />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        key={index}
        ref={img}
        className={styles.photo}
        style={{ touchAction: "none" }}
        src={resolveImageSrc(images[index].path, 1600)}
        alt={t("photoAlt", { name, index: index + 1 })}
        draggable={false}
        onLoad={onLoad}
      />
      <Glass shape="pill" data-bar className={styles.bar} data-on>
        <button type="button" className={styles.btn} aria-label={t("prevPhoto")} disabled={index === 0} onClick={() => go(-1)}><ChevronLeft /></button>
        <span className={styles.count}>{index + 1} / {images.length}</span>
        <button type="button" className={styles.btn} aria-label={t("nextPhoto")} disabled={index === images.length - 1} onClick={() => go(1)}><ChevronRight /></button>
        <span className={styles.sep} />
        <button type="button" className={styles.btn} aria-label={t("close")} onClick={close}><X /></button>
      </Glass>
    </div>
  );
}
