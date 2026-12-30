"use client";

import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { BookImage, ChevronLeft, ChevronRight, FolderPlus, ImageOff, Info, Play, Trash2, X } from "lucide-react";
import { useIsAdmin } from "@/hooks/use-is-admin";
import { getRootScale } from "@/hooks/use-root-scale";
import { cn } from "@/lib/utils";
import { fetchJsonOrThrow } from "@/lib/photos/fetch-json";
import { Glass, GlassButton } from "../glass";
import { AddToAlbum, DeletePhotos, useNotice } from "./dialogs";
import { CLOSE_EASE, CLOSE_MS, OPEN_CLIP, OPEN_EASE, OPEN_MS, over, rectOf, stillPlease, type Print } from "./flight";
import { useFormat } from "./format";
import { detailQuery, InfoPanel } from "./info-panel";
import { fileOf, thumbOf, type PhotoItem, type Rect } from "./types";
import { PhotoVideo, togglePlay, VideoBar } from "./video";
import styles from "./photos.module.css";

const useIsoLayoutEffect = typeof window === "undefined" ? () => undefined : useLayoutEffect;

/** Between two photos while sliding, px. */
const APART = 28;
const IDLE_MS = 2600;

interface Pose {
  s: number;
  x: number;
  y: number;
}
const REST: Pose = { s: 1, x: 0, y: 0 };
const css = (p: Pose) => `translate(${p.x}px, ${p.y}px) scale(${p.s})`;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** Stops an element where it is right now, mid-animation or not. */
function hold(el: HTMLElement): Pose {
  const m = new DOMMatrix(getComputedStyle(el).transform);
  for (const a of el.getAnimations()) a.cancel();
  const p = { s: m.a, x: m.e, y: m.f };
  el.style.transform = css(p);
  return p;
}

/** From wherever it is to `to`; can be caught by `hold` at any time. */
function glide(el: HTMLElement, to: Pose, ms: number, easing = OPEN_EASE) {
  const from = css(hold(el));
  el.style.transform = css(to);
  return el.animate([{ transform: from }, { transform: css(to) }], { duration: stillPlease() ? 1 : ms, easing });
}

interface Props {
  photo: (i: number) => PhotoItem | undefined;
  total: number;
  index: number;
  item: PhotoItem;
  /** Album it was opened from: its cover can be set here. */
  albumId: string | null;
  /** On the way back to the grid. Turning it off again brings the photo back. */
  closing: boolean;
  /** Opened by its address: there is nothing to grow out of. */
  plain: boolean;
  print: (i: number, ratio: number) => Print | null;
  onStep: (i: number) => void;
  onClose: () => void;
  onGone: () => void;
  onDeleted: (id: string) => void;
}

const shapeOf = (p: PhotoItem) => (p.width && p.height ? p.width / p.height : 1);

export function Viewer({ photo, total, index, item, albumId, closing, plain, print, onStep, onClose, onGone, onDeleted }: Props) {
  const t = useTranslations("photos");
  const f = useFormat();
  const qc = useQueryClient();
  const isAdmin = useIsAdmin();
  const [notice, say] = useNotice();
  const root = useRef<HTMLDivElement>(null);
  const shade = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  // Slides are placed relative to the first one. When photos before this one
  // come or go, its number changes but it must not move.
  const [seat, setSeat] = useState({ base: index, id: item.id, index });
  if (seat.id !== item.id || seat.index !== index) setSeat({ base: seat.id === item.id ? seat.base + index - seat.index : seat.base, id: item.id, index });
  const { base } = seat;
  const [win, setWin] = useState(() => ({ w: innerWidth, h: innerHeight, u: getRootScale() }));
  const [info, setInfo] = useState(false);
  const [dialog, setDialog] = useState<"add" | "delete" | null>(null);
  const [arrived, setArrived] = useState(false);
  const [settled, setSettled] = useState<number | null>(null); // the photo that has been still for a moment
  const [sharp, setSharp] = useState<string | null>(null);
  const [video, setVideo] = useState<HTMLVideoElement | null>(null);
  /** Real proportions, where the database has them wrong (videos filmed upright). */
  const [real, setReal] = useState<Record<string, number>>({});

  useEffect(() => {
    const onResize = () => setWin({ w: innerWidth, h: innerHeight, u: getRootScale() });
    addEventListener("resize", onResize);
    return () => removeEventListener("resize", onResize);
  }, []);

  // ── Where a photo rests ──
  const phone = win.w < 640;
  const rem = 16 * win.u;
  const area: Rect = !info ? { x: 0, y: 0, w: win.w, h: win.h } : phone ? { x: 0, y: 0, w: win.w, h: win.h - sheetHeight(win.h, rem) } : { x: 0, y: 0, w: win.w - 22.5 * rem, h: win.h };
  const ratio = (p: PhotoItem) => real[p.id] ?? shapeOf(p);
  const fit = (p: PhotoItem): Rect => {
    const r = ratio(p);
    // small pictures are enlarged, but not into mush
    const w = Math.min(area.w, area.h * r, p.isVideo || !p.width ? Infinity : p.width * 1.6);
    return { x: area.x + (area.w - w) / 2, y: area.y + (area.h - w / r) / 2, w, h: w / r };
  };
  const step = win.w + APART;
  const box = fit(item);
  const pose = useRef<Pose>(REST);
  const frame = (i = index) => track.current?.querySelector<HTMLElement>(`[data-slide="${i}"] > [data-frame]`) ?? null;

  // ── In and out ──
  const moving = useRef<Animation | null>(null);
  const enter = (from: { transform: string; clipPath: string } | null) => {
    const el = frame();
    if (!el || !shade.current) return;
    moving.current?.cancel();
    pose.current = REST;
    el.style.transform = css(REST);
    const dark = getComputedStyle(shade.current).opacity;
    shade.current.style.opacity = "1";
    if (!plain) shade.current.animate([{ opacity: dark }, { opacity: 1 }], { duration: OPEN_MS * 0.8, easing: "ease-out" });
    const a = from && !stillPlease()
      ? el.animate([from, { transform: css(REST), clipPath: OPEN_CLIP }], { duration: OPEN_MS, easing: OPEN_EASE })
      : el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160 });
    moving.current = a;
    a.onfinish = () => setArrived(true);
  };
  const leave = () => {
    const el = frame();
    const tr = track.current;
    if (!el || !tr || !shade.current) return onGone();
    // As it looks this very moment, whatever was still moving.
    const now = rectOf(el);
    const clip = getComputedStyle(el).clipPath;
    hold(tr);
    tr.style.transform = css({ s: 1, x: -(index - base) * step, y: 0 });
    for (const a of el.getAnimations()) a.cancel();
    const from = { transform: css({ s: now.w / box.w, x: now.x - box.x, y: now.y - box.y }), clipPath: clip === "none" ? OPEN_CLIP : clip };
    const dark = getComputedStyle(shade.current).opacity;
    shade.current.style.opacity = "0";
    shade.current.animate([{ opacity: dark }, { opacity: 0 }], { duration: CLOSE_MS, easing: "ease-in-out" });
    const home = print(index, box.w / box.h);
    const a = home && !stillPlease()
      ? el.animate([from, over(home, box)], { duration: CLOSE_MS, easing: CLOSE_EASE, fill: "forwards" })
      : el.animate([{ ...from, opacity: 1 }, { ...from, opacity: 0 }], { duration: 150, fill: "forwards" });
    moving.current = a;
    a.onfinish = onGone;
  };
  const was = useRef<boolean | null>(null);
  useIsoLayoutEffect(() => {
    if (was.current === closing) return;
    const opening = was.current === null;
    was.current = closing;
    if (closing) leave();
    else if (opening) {
      root.current?.focus({ preventScroll: true });
      const from = plain ? null : print(index, box.w / box.h);
      enter(from && over(from, box));
    } else {
      // Changed one's mind on the way out.
      const el = frame();
      const c = el && getComputedStyle(el);
      if (c) enter({ transform: c.transform, clipPath: c.clipPath });
    }
  });

  // ── From one photo to the next ──
  const shown = useRef(index - base);
  const hurry = useRef(0); // speed of the finger when it let go, px/ms
  useIsoLayoutEffect(() => {
    const tr = track.current;
    const at = index - base;
    if (!tr || shown.current === at) return;
    const d = at - shown.current;
    shown.current = at;
    pose.current = REST;
    const to = -at * step;
    if (closing) return;
    const p = hold(tr);
    // Keys can be faster than the slide: never fall behind by more than a photo.
    if (Math.abs(p.x - to) > step) tr.style.transform = css({ s: 1, x: to + Math.sign(d) * step, y: 0 });
    const way = Math.min(step, Math.abs(p.x - to));
    glide(tr, { s: 1, x: to, y: 0 }, hurry.current ? clamp((way / hurry.current) * 1.5, 130, 270) : 270);
    hurry.current = 0;
    for (const el of tr.querySelectorAll<HTMLElement>("[data-frame]")) if (el.parentElement?.dataset.slide !== String(index)) glide(el, REST, 200);
  }, [index, base, step, closing]);

  // the track stays on its photo when the window changes
  useIsoLayoutEffect(() => {
    if (track.current && !track.current.getAnimations().length) track.current.style.transform = css({ s: 1, x: -shown.current * step, y: 0 });
  }, [step]);

  // The photo makes room for the panel: same picture, new size, no jump.
  const last = useRef({ id: item.id, box, info });
  useIsoLayoutEffect(() => {
    const l = last.current;
    last.current = { id: item.id, box, info };
    const el = frame();
    if (!el || l.id !== item.id || l.info === info || closing) return;
    const p = hold(el);
    pose.current = REST;
    el.style.transform = css({ s: (l.box.w * p.s) / box.w, x: l.box.x + p.x - box.x, y: l.box.y + p.y - box.y });
    glide(el, REST, 220);
  });

  const go = useCallback((d: number, speed = 0) => {
    const i = index + d;
    if (i < 0 || i >= total || !photo(i)) return false;
    hurry.current = speed;
    onStep(i);
    return true;
  }, [index, total, photo, onStep]);

  // Full size only for photos one stays on.
  useEffect(() => {
    if (!arrived || closing || settled === index) return;
    const id = setTimeout(() => setSettled(index), settled === null ? 0 : 130);
    return () => clearTimeout(id);
  }, [arrived, closing, settled, index]);

  // ── Controls fade when nothing happens ──
  const idle = useRef(0);
  const wake = useCallback((touch = false) => {
    const el = root.current;
    if (!el) return;
    delete el.dataset.idle;
    clearTimeout(idle.current);
    if (!touch) idle.current = window.setTimeout(() => {
      if (!el.querySelector("[data-chrome]:hover, [data-chrome] :focus-visible")) el.dataset.idle = "";
    }, IDLE_MS);
  }, []);
  useEffect(() => {
    wake();
    return () => clearTimeout(idle.current);
  }, [wake]);

  // ── Zoom ──
  const most = Math.max(4, item.width ? (item.width / box.w) * 1.5 : 4);
  /** Keeps a zoomed photo from leaving the screen; centred where it is smaller. */
  const bound = (p: Pose): Pose => {
    if (p.s <= 1) return REST;
    const axis = (v: number, at: number, len: number, from: number, room: number) => {
      const l = len * p.s;
      return l <= room ? from + (room - l) / 2 - at : clamp(v, from + room - l - at, from - at);
    };
    return { s: p.s, x: axis(p.x, box.x, box.w, area.x, area.w), y: axis(p.y, box.y, box.h, area.y, area.h) };
  };
  const zoomed = (p: Pose, s: number, cx: number, cy: number): Pose => {
    const k = s / p.s;
    const px = cx - box.x;
    const py = cy - box.y;
    return { s, x: px - (px - p.x) * k, y: py - (py - p.y) * k };
  };
  const pose_ = (p: Pose, ms = 0) => {
    const el = frame();
    if (!el) return;
    pose.current = p;
    if (ms) glide(el, p, ms);
    else el.style.transform = css(p);
    if (stage.current) stage.current.dataset.zoomed = p.s > 1.01 ? "" : "no";
  };
  const wheel = useRef<(e: WheelEvent) => void>(null);
  useIsoLayoutEffect(() => {
    wheel.current = (e) => {
      e.preventDefault();
      if (closing || !arrived) return;
      const s = clamp(pose.current.s * Math.exp(-e.deltaY * (e.ctrlKey ? 0.012 : 0.0019)), 1, most);
      pose_(bound(zoomed(pose.current, s, e.clientX, e.clientY)), Math.abs(e.deltaY) > 40 ? 130 : 0);
    };
  });
  useEffect(() => {
    const el = stage.current;
    const on = (e: WheelEvent) => wheel.current?.(e);
    el?.addEventListener("wheel", on, { passive: false });
    return () => el?.removeEventListener("wheel", on);
  }, []);
  const flip = (x: number, y: number) => pose_(pose.current.s > 1.01 ? REST : bound(zoomed(pose.current, clamp(item.width ? item.width / devicePixelRatio / box.w : 2.5, 2, Math.min(4, most)), x, y)), 220);

  // ── Fingers and mouse ──
  const hand = useRef({
    at: new Map<number, { x: number; y: number }>(),
    mode: null as null | "pan" | "swipe" | "pull" | "pinch" | "none",
    x: 0, y: 0, t: 0,
    from: REST, track: 0,
    span: 1, mid: { x: 0, y: 0 },
    v: { x: 0, y: 0, t: 0 },
    tap: { t: 0, x: 0, y: 0 },
  });
  const settle = () => {
    root.current?.removeAttribute("data-pull");
    if (shade.current) {
      const o = getComputedStyle(shade.current).opacity;
      shade.current.style.opacity = "1";
      shade.current.animate([{ opacity: o }, { opacity: 1 }], { duration: 180 });
    }
  };
  const down = (e: React.PointerEvent) => {
    const el = frame();
    const h = hand.current;
    if (!el || closing || !arrived || (e.pointerType === "mouse" && e.button)) return;
    h.at.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (h.at.size === 1) {
      h.mode = null;
      Object.assign(h, { x: e.clientX, y: e.clientY, t: e.timeStamp, v: { x: 0, y: 0, t: e.timeStamp } });
      h.from = hold(el);
      pose.current = h.from;
      h.track = track.current ? hold(track.current).x : 0;
    } else if (h.at.size === 2) {
      if (h.mode === "pull") settle();
      const [a, b] = [...h.at.values()];
      h.mode = "pinch";
      h.from = pose.current;
      h.span = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      h.mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    }
  };
  const move = (e: React.PointerEvent) => {
    if (e.pointerType === "mouse") wake();
    const h = hand.current;
    const p = h.at.get(e.pointerId);
    if (!p) return;
    const dt = Math.max(1, e.timeStamp - h.v.t);
    h.v = { x: h.v.x * 0.6 + ((e.clientX - p.x) / dt) * 0.4, y: h.v.y * 0.6 + ((e.clientY - p.y) / dt) * 0.4, t: e.timeStamp };
    p.x = e.clientX;
    p.y = e.clientY;
    if (h.mode === "pinch") {
      const [a, b] = [...h.at.values()];
      if (!b) return;
      const s = h.from.s * (Math.hypot(a.x - b.x, a.y - b.y) / h.span);
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const z = zoomed(h.from, s < 1 ? 1 - (1 - s) * 0.45 : Math.min(s, most * 1.15), h.mid.x, h.mid.y);
      pose_({ ...z, x: z.x + mid.x - h.mid.x, y: z.y + mid.y - h.mid.y });
      return;
    }
    const dx = e.clientX - h.x;
    const dy = e.clientY - h.y;
    if (!h.mode) {
      if (Math.hypot(dx, dy) < 7) return;
      h.mode = h.from.s > 1.01 ? "pan" : Math.abs(dx) > Math.abs(dy) ? "swipe" : dy > 0 ? "pull" : "none";
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // already released
      }
      if (h.mode === "pull" && root.current) root.current.dataset.pull = "";
    }
    if (h.mode === "pan") pose_({ s: h.from.s, x: h.from.x + dx, y: h.from.y + dy });
    else if (h.mode === "swipe" && track.current) {
      const wall = (dx > 0 && index === 0) || (dx < 0 && index === total - 1);
      track.current.style.transform = css({ s: 1, x: h.track + dx * (wall ? 0.28 : 1), y: 0 });
    } else if (h.mode === "pull") {
      const k = clamp(dy / win.h, 0, 1);
      const s = 1 - k * 0.45;
      // shrinks around the finger
      const z = zoomed(REST, s, h.x, h.y);
      pose_({ s, x: z.x + dx, y: z.y + Math.max(dy, dy * 0.3) });
      if (shade.current) shade.current.style.opacity = String(1 - k * 1.5);
    }
  };
  const up = (e: React.PointerEvent) => {
    const h = hand.current;
    if (!h.at.delete(e.pointerId)) return;
    const dx = e.clientX - h.x;
    const dy = e.clientY - h.y;
    const fresh = e.timeStamp - h.v.t < 60;
    const v = fresh ? h.v : { x: 0, y: 0 };
    if (h.at.size) {
      // one finger stays: go on panning with it
      const [p] = [...h.at.values()];
      Object.assign(h, { mode: pose.current.s > 1.01 ? "pan" : "none", x: p.x, y: p.y, from: pose.current });
      return;
    }
    const mode = h.mode;
    h.mode = null;
    if (mode === "swipe") {
      const d = dx < 0 ? 1 : -1;
      const enough = Math.abs(dx) > win.w * 0.22 || (Math.abs(v.x) > 0.35 && Math.sign(v.x) === -d);
      if (!(enough && e.type !== "pointercancel" && go(d, Math.max(1.4, Math.abs(v.x)))) && track.current) glide(track.current, { s: 1, x: -(index - base) * step, y: 0 }, 240);
    } else if (mode === "pull") {
      if (e.type !== "pointercancel" && (dy > win.h * 0.14 || v.y > 0.5)) onClose();
      else {
        settle();
        pose_(REST, 220);
      }
    } else if (mode === "pan" || mode === "pinch") {
      const throwIt = mode === "pan" ? 130 : 0;
      const p = pose.current;
      pose_(bound({ s: Math.min(p.s, most), x: p.x + v.x * throwIt, y: p.y + v.y * throwIt }), 260);
    } else {
      // Not moved. The track or the photo may have been caught on its way.
      if (track.current) glide(track.current, { s: 1, x: -(index - base) * step, y: 0 }, 200);
      if (css(bound(pose.current)) !== css(pose.current)) pose_(bound(pose.current), 200);
      if (mode === null && e.type === "pointerup" && e.timeStamp - h.t < 350) {
        const twice = e.timeStamp - h.tap.t < 320 && Math.hypot(e.clientX - h.tap.x, e.clientY - h.tap.y) < 32;
        h.tap = twice ? { t: 0, x: 0, y: 0 } : { t: e.timeStamp, x: e.clientX, y: e.clientY };
        if (twice) flip(e.clientX, e.clientY);
        else if (e.pointerType !== "mouse" && root.current) {
          if (root.current.dataset.idle === undefined) root.current.dataset.idle = "";
          else wake(true);
        } else if (item.isVideo && video && (e.target as Element).closest("[data-frame]")) togglePlay(video);
      }
    }
  };

  // ── Actions ──
  const { data: detail } = useQuery({ ...detailQuery(item.id), enabled: dialog === "add" });
  const cover = useMutation({
    mutationFn: () => fetchJsonOrThrow(`/api/photos/albums/${albumId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ coverItemId: item.id }) }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["photo-album", albumId] });
      void qc.invalidateQueries({ queryKey: ["photo-albums"] });
      say(t("coverSet"));
    },
    onError: () => say(t("actionFailed"), false),
  });

  useEffect(() => {
    if (closing || dialog) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
      const range = (e.target as HTMLElement).matches?.("input");
      const act = {
        ArrowLeft: () => !range && go(-1), ArrowRight: () => !range && go(1),
        Escape: () => (info ? setInfo(false) : onClose()),
        i: () => setInfo((o) => !o),
        "+": () => pose_(bound(zoomed(pose.current, clamp(pose.current.s * 1.5, 1, most), area.x + area.w / 2, area.y + area.h / 2)), 180),
        "-": () => pose_(bound(zoomed(pose.current, clamp(pose.current.s / 1.5, 1, most), area.x + area.w / 2, area.y + area.h / 2)), 180),
        "0": () => pose_(REST, 180),
        " ": () => video && !(e.target as HTMLElement).closest("button") && togglePlay(video),
      }[e.key === "=" ? "+" : e.key];
      if (!act || (range && e.key.startsWith("Arrow"))) return;
      if (e.key === " " && (!video || (e.target as HTMLElement).closest("button"))) return;
      e.preventDefault();
      act();
      wake();
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  });

  const slides = [];
  for (let i = Math.max(0, index - 2); i <= Math.min(total - 1, index + 2); i++) {
    const p = i === index ? item : photo(i);
    if (p) slides.push({ i, p });
  }
  const ready = sharp === item.id || item.isVideo;
  const date = f.day(item.takenAt);

  return (
    <div ref={root} role="dialog" aria-modal="true" aria-label={item.fileName} tabIndex={-1} className={styles.viewer} data-closing={closing || undefined} data-info={info || undefined}>
      <div ref={shade} className={styles.shade} />
      <div ref={stage} className={styles.stage} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        <div ref={track} className={styles.track}>
          {slides.map(({ i, p }) => {
            const b = fit(p);
            return (
              <div key={p.id} data-slide={i} className={styles.slide} style={{ left: (i - base) * step }}>
                <Picture
                  item={p} x={b.x} y={b.y} w={b.w} h={b.h}
                  load={settled !== null && Math.abs(i - settled) <= 1 && (i === settled || ready)}
                  onSharp={setSharp}
                  onShape={setReal}
                >
                  {p.isVideo && i === index && settled === index && !closing ? <PhotoVideo id={p.id} onElement={setVideo} /> : null}
                </Picture>
              </div>
            );
          })}
        </div>
      </div>

      <div className={cn(styles.chrome, styles.scrim)} />
      <GlassButton data-chrome icon={<X />} label={t("close")} onClick={onClose} className={cn(styles.chrome, styles.close)} />
      <div className={cn(styles.chrome, styles.caption)}>
        <strong>
          {date}
          <span>{f.time(item.takenAt)}</span>
        </strong>
        <small>{item.fileName}</small>
      </div>
      <Glass shape="pill" data-chrome className={cn(styles.chrome, styles.tools)}>
        {albumId && <Tool icon={<BookImage />} label={t("setAsCover")} disabled={cover.isPending} onClick={() => cover.mutate()} />}
        <Tool icon={<FolderPlus />} label={t("addToAlbum")} onClick={() => setDialog("add")} />
        <Tool icon={<Info />} label={t("infoTitle")} pressed={info} onClick={() => setInfo((o) => !o)} />
        {isAdmin && <Tool icon={<Trash2 />} label={t("deletePhoto")} onClick={() => setDialog("delete")} />}
      </Glass>
      {index > 0 && <GlassButton data-chrome icon={<ChevronLeft />} label={t("previous")} onClick={() => go(-1)} className={cn(styles.chrome, styles.prev)} />}
      {index < total - 1 && <GlassButton data-chrome icon={<ChevronRight />} label={t("next")} onClick={() => go(1)} className={cn(styles.chrome, styles.next)} />}
      {video && <VideoBar video={video} />}
      {info && !closing && <InfoPanel item={item} onClose={() => setInfo(false)} />}

      {dialog === "add" && detail && <AddToAlbum libraryId={detail.libraryId} itemIds={[item.id]} onClose={() => setDialog(null)} />}
      {dialog === "delete" && (
        <DeletePhotos
          ids={[item.id]} onClose={() => setDialog(null)}
          onDeleted={() => {
            setDialog(null);
            onDeleted(item.id);
          }}
        />
      )}
      {notice}
    </div>
  );
}

const sheetHeight = (h: number, rem: number) => Math.min(h * 0.56, 27 * rem);

function Tool({ icon, label, pressed, ...rest }: { icon: React.ReactNode; label: string; pressed?: boolean; disabled?: boolean; onClick: () => void }) {
  return (
    <button type="button" title={label} aria-label={label} aria-pressed={pressed} className={cn("focus-ring", styles.tool)} {...rest}>
      {icon}
    </button>
  );
}

interface PictureProps {
  item: PhotoItem;
  x: number;
  y: number;
  w: number;
  h: number;
  /** May fetch the full file. */
  load: boolean;
  onSharp: (id: string) => void;
  onShape: (f: (o: Record<string, number>) => Record<string, number>) => void;
  children: React.ReactNode;
}

/** The small picture at once, the full one over it when it has arrived. */
const Picture = memo(function Picture({ item, x, y, w, h, load, onSharp, onShape, children }: PictureProps) {
  const t = useTranslations("photos");
  const [ready, setReady] = useState(false);
  const [bad, setBad] = useState(false);
  const { id, isVideo } = item;
  useEffect(() => {
    if (!load || ready || isVideo) return;
    let alive = true;
    const im = new Image();
    im.src = fileOf(id);
    const done = (ok: boolean) => {
      if (!alive) return;
      setReady(ok);
      setBad(!ok);
      onSharp(id);
    };
    im.decode().then(() => done(true), () => done(false));
    return () => {
      alive = false;
      if (!im.complete) im.src = ""; // moved on: stop the download
    };
  }, [load, ready, isVideo, id, onSharp]);
  return (
    <div data-frame className={styles.frame} style={{ left: x, top: y, width: w, height: h }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={thumbOf(id)} alt={item.fileName} decoding="sync" draggable={false}
        onError={(e) => (e.currentTarget.hidden = true)}
        onLoad={(e) => {
          const r = e.currentTarget.naturalWidth / e.currentTarget.naturalHeight;
          if (Math.abs(r / (w / h) - 1) > 0.05) onShape((o) => ({ ...o, [id]: r }));
        }}
      />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {ready && <img src={fileOf(id)} alt="" decoding="sync" draggable={false} className={styles.sharp} data-layer="sharp" data-in="" />}
      {bad && (
        <span className={styles.badge} role="img" aria-label={t("actionFailed")}>
          <ImageOff />
        </span>
      )}
      {isVideo && !children && (
        <span className={styles.badge}>
          <Play className="fill-current" />
        </span>
      )}
      {children}
    </div>
  );
});
