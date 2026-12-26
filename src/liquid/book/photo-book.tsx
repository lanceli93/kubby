"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslations } from "next-intl";
import { ChevronLeft, ChevronRight, Maximize2, X } from "lucide-react";
import { Glass } from "@/liquid/glass";
import styles from "./book.module.css";
import type { BookEngine, Hit } from "./engine";
import { PhotoViewer } from "./photo-viewer";
import { acquire, coverFor, type Hold } from "./session";
import type { BookImage, BookPerson, BookState } from "./types";
import { useBookLabels } from "./use-labels";
import { prefersReducedMotion } from "./util";

interface Props {
  person: BookPerson;
  images: BookImage[];
  /** Called when the book has landed back on its cover. */
  onClose: () => void;
}

const START: BookState = { ready: false, closing: false, spread: 0, total: 0, zoomed: false, single: false, canPrev: false, canNext: false, images: [] };

/**
 * Full-screen photo book. If a <BookCover> with the same person.id is on the
 * page the book grows out of it and goes back to it; otherwise it fades in.
 */
export function PhotoBook(props: Props) {
  // Only ever rendered after a click, but keep SSR safe.
  if (typeof document === "undefined") return null;
  return createPortal(<Book {...props} />, document.body);
}

function Book({ person, images, onClose }: Props) {
  const t = useTranslations("book");
  const labels = useBookLabels(person, images.length);
  // The book is bound with the photos it was opened with.
  const [set] = useState(() => ({ person, images, labels, cover: coverFor(person.id), fades: !coverFor(person.id) || prefersReducedMotion() }));
  const root = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const cut = useRef<HTMLCanvasElement>(null);
  const engine = useRef<BookEngine | null>(null);
  const [state, setState] = useState(START);
  const [plain, setPlain] = useState(false);
  const [photo, setPhoto] = useState<number | null>(null);
  const [leaving, setLeaving] = useState(false);
  const closed = useRef(onClose);
  useEffect(() => { closed.current = onClose; });

  useEffect(() => {
    let alive = true;
    let hold: Hold | null = null;
    acquire(set.person, set.images, set.labels).then(
      (h) => {
        if (!alive) { h.release(); return; }
        hold = h;
        const e = h.engine;
        engine.current = e;
        e.onState = (s) => { if (alive) setState(s); };
        e.onCut = (from) => {
          const c = cut.current;
          if (!c) return;
          c.width = from.width;
          c.height = from.height;
          c.getContext("2d")?.drawImage(from, 0, 0);
          c.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, easing: "ease-out" });
        };
        if (set.cover) e.attachCover(set.cover);
        if (process.env.NODE_ENV !== "production") (window as unknown as { __book?: BookEngine }).__book = e;
        if (host.current) void e.enter(host.current);
      },
      () => {
        if (!alive) return;
        setPlain(true);
        setPhoto(0);
      },
    );
    return () => {
      alive = false;
      const e = engine.current;
      engine.current = null;
      if (e) { e.onState = null; e.onCut = null; void e.leaveNow(); }
      hold?.release();
      set.cover?.show(true);
    };
  }, [set]);

  // The page behind stays put and out of the way.
  useEffect(() => {
    const html = document.documentElement;
    const was = document.body.style.overflow;
    const focus = document.activeElement;
    document.body.style.overflow = "hidden";
    html.dataset.book = "open";
    root.current?.focus({ preventScroll: true });
    return () => {
      document.body.style.overflow = was;
      delete html.dataset.book;
      if (focus instanceof HTMLElement) focus.focus({ preventScroll: true });
    };
  }, []);

  const close = useCallback(() => {
    const e = engine.current;
    if (!e) { closed.current(); return; }
    setLeaving(true);
    if (set.fades) { setTimeout(() => closed.current(), 150); return; }
    void e.leave().then(() => closed.current());
  }, [set]);

  const seeOriginal = useCallback(() => {
    const first = state.images[0];
    if (first != null) setPhoto(first);
  }, [state.images]);

  useEffect(() => {
    if (photo != null) return;
    const key = (ev: KeyboardEvent) => {
      const e = engine.current;
      if (ev.altKey || ev.ctrlKey || ev.metaKey) return;
      if (ev.key === "Tab") {
        // Keep focus inside the book.
        const all = [...(root.current?.querySelectorAll<HTMLElement>("button:not(:disabled)") ?? [])];
        if (!all.length) return;
        const i = all.indexOf(document.activeElement as HTMLElement);
        const n = ev.shiftKey ? (i <= 0 ? all.length - 1 : i - 1) : (i + 1) % all.length;
        ev.preventDefault();
        all[n].focus();
        return;
      }
      if ((ev.key === "Enter" || ev.key === " ") && ev.target instanceof HTMLButtonElement) return;
      const act: Record<string, () => void> = {
        Escape: () => (e && state.zoomed ? e.resetZoom() : close()),
        ArrowRight: () => e?.next(), ArrowDown: () => e?.next(), PageDown: () => e?.next(), " ": () => e?.next(),
        ArrowLeft: () => e?.prev(), ArrowUp: () => e?.prev(), PageUp: () => e?.prev(),
        Home: () => e?.home(), End: () => e?.end(),
        Enter: seeOriginal,
        "+": () => e?.zoomAt(innerWidth / 2, innerHeight / 2, 1.35), "=": () => e?.zoomAt(innerWidth / 2, innerHeight / 2, 1.35),
        "-": () => e?.zoomAt(innerWidth / 2, innerHeight / 2, 1 / 1.35),
      };
      const run = act[ev.key];
      if (!run) return;
      ev.preventDefault();
      ev.stopPropagation();
      run();
    };
    addEventListener("keydown", key, true);
    return () => removeEventListener("keydown", key, true);
  }, [close, photo, seeOriginal, state.zoomed]);

  // Pointer: drag a page, pan when close up, pinch, click.
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const fingers = new Map<number, { x: number; y: number }>();
    let press: { id: number; x: number; y: number; moved: boolean; hit: Hit; lx: number; lt: number; v: number } | null = null;
    let pinch = 0;
    const spread = () => {
      const [a, b] = [...fingers.values()];
      return { d: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    };
    const down = (ev: PointerEvent) => {
      const e = engine.current;
      if (!e || ev.button > 0) return;
      try { el.setPointerCapture(ev.pointerId); } catch { /* pointer already gone */ }
      fingers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      if (fingers.size === 2) {
        e.up(false, 0);
        press = null;
        pinch = spread().d;
        return;
      }
      if (fingers.size > 2) return;
      press = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, moved: false, hit: e.down(ev.clientX, ev.clientY), lx: ev.clientX, lt: ev.timeStamp, v: 0 };
    };
    const move = (ev: PointerEvent) => {
      const e = engine.current;
      if (!e) return;
      if (fingers.has(ev.pointerId)) fingers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      if (fingers.size === 2 && pinch) {
        const s = spread();
        e.zoomAt(s.x, s.y, s.d / pinch);
        pinch = s.d;
        return;
      }
      if (press && press.id === ev.pointerId) {
        const dx = ev.clientX - press.x;
        if (!press.moved && Math.hypot(dx, ev.clientY - press.y) < 6) return;
        press.moved = true;
        const dt = Math.max(1, ev.timeStamp - press.lt);
        press.v = press.v * 0.6 + ((ev.clientX - press.lx) / dt) * 0.4;
        press.lx = ev.clientX;
        press.lt = ev.timeStamp;
        el.style.cursor = "grabbing";
        e.move(ev.clientX, ev.clientY, dx);
        return;
      }
      if (ev.pointerType === "touch") return;
      const h = e.hit(ev.clientX, ev.clientY);
      e.hint(h);
      el.style.cursor = h.kind === "photo" ? "zoom-in" : h.kind === "turn" ? "pointer" : h.kind === "page" ? "grab" : "";
    };
    const up = (ev: PointerEvent) => {
      const e = engine.current;
      fingers.delete(ev.pointerId);
      if (fingers.size < 2) pinch = 0;
      if (!e || !press || press.id !== ev.pointerId) return;
      const p = press;
      press = null;
      const stale = ev.timeStamp - p.lt > 90;
      e.up(p.moved, p.moved && !stale ? p.v : 0);
      el.style.cursor = "";
      if (p.moved || ev.type === "pointercancel") return;
      if (p.hit.kind === "photo") { e.hint(null); setPhoto(p.hit.index); return; }
      if (p.hit.dir > 0) e.next();
      else e.prev();
    };
    const out = () => engine.current?.hint(null);
    const wheel = (ev: WheelEvent) => {
      ev.preventDefault();
      const px = ev.deltaMode === 1 ? ev.deltaY * 30 : ev.deltaY;
      engine.current?.zoomAt(ev.clientX, ev.clientY, Math.exp(-px * 0.0014));
    };
    const size = () => engine.current?.resize();
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    el.addEventListener("pointerleave", out);
    el.addEventListener("wheel", wheel, { passive: false });
    addEventListener("resize", size);
    return () => {
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      el.removeEventListener("pointerleave", out);
      el.removeEventListener("wheel", wheel);
      removeEventListener("resize", size);
    };
  }, []);

  const showPhoto = useCallback((i: number) => {
    setPhoto(i);
    engine.current?.showImage(i);
  }, []);
  const origin = useCallback((i: number) => engine.current?.photoRect(i) ?? null, []);
  const label = state.spread === 0 ? t("titlePage") : state.spread === state.total ? t("lastPage") : `${state.spread} / ${state.total - 1}`;

  return (
    <div ref={root} role="dialog" aria-modal="true" aria-label={t("open", { name: person.name, count: images.length })} tabIndex={-1} className={styles.root} data-plain={plain || undefined} data-rise={set.fades ? "" : undefined} data-closing={leaving || undefined}>
      <div ref={host} className={styles.host} />
      <canvas ref={cut} className={styles.cut} aria-hidden />
      {!plain && (
        <Glass shape="pill" className={styles.bar} data-on={(state.ready && !leaving && photo == null) || undefined}>
          <button type="button" className={styles.btn} aria-label={t("prev")} disabled={!state.canPrev} onClick={() => engine.current?.prev()}><ChevronLeft /></button>
          <span className={styles.count} aria-live="polite">{label}</span>
          <button type="button" className={styles.btn} aria-label={t("next")} disabled={!state.canNext} onClick={() => engine.current?.next()}><ChevronRight /></button>
          <span className={styles.sep} />
          <button type="button" className={`${styles.btn} ${styles.text}`} disabled={!state.images.length} onClick={seeOriginal}><Maximize2 />{t("original")}</button>
          <span className={styles.sep} />
          <button type="button" className={styles.btn} aria-label={t("close")} onClick={close}><X /></button>
        </Glass>
      )}
      {photo != null && images[photo] && (
        <PhotoViewer images={images} index={photo} name={person.name} onIndex={showPhoto} onClose={() => (plain ? closed.current() : setPhoto(null))} origin={plain ? undefined : origin} />
      )}
    </div>
  );
}
