"use client";

import { useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { Bookmark, Camera, ImageOff, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { GlassToast } from "@/components/ui/glass-toast";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { FrameScrubberProps } from "@/components/movie/frame-scrubber";
import { fetchOk } from "@/components/shared/use-error-toast";
import { GlassSegmented } from "@/liquid/glass";
import { BUILTIN_BOOKMARK_ICONS, getBuiltinIcon } from "@/lib/bookmark-icons";
import { resolveImageSrc } from "@/lib/image-utils";
import { Face } from "./cast-editor";
import { ChipField } from "./fields";
import "./meta.css";

function clock(total: number): string {
  const s = Math.max(0, Math.round(total));
  const p = (n: number) => String(n).padStart(2, "0");
  return `${Math.floor(s / 3600)}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}`;
}

/** "1:23:45", "23:45" or plain seconds. */
function parseClock(text: string): number | null {
  const parts = text.trim().replaceAll("：", ":").split(":");
  if (!text.trim() || parts.length > 3 || parts.some((p) => !/^\d+(\.\d+)?$/.test(p))) return null;
  return parts.reduce((sum, p) => sum * 60 + Number(p), 0);
}

/**
 * Newest wanted frame only: while one is being extracted, later requests
 * replace each other instead of queueing up ffmpeg jobs.
 */
function useFrame(urlAt: (second: number) => string) {
  const [shown, setShown] = useState<{ url: string; second: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const job = useRef<{ running: string | null; next: { url: string; second: number } | null }>({ running: null, next: null });
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => void (live.current = false);
  }, []);
  const load = (want: { url: string; second: number }) => {
    const img = new Image();
    job.current.running = want.url;
    setBusy(true);
    const done = (ok: boolean) => {
      if (!live.current) return;
      job.current.running = null;
      setFailed(!ok);
      // Never leave another second's picture under this time.
      setShown(ok ? want : null);
      const next = job.current.next;
      job.current.next = null;
      if (next && next.url !== want.url) load(next);
      else setBusy(false);
    };
    img.onload = () => done(true);
    img.onerror = () => done(false);
    img.src = want.url;
  };
  return {
    shown,
    busy,
    failed,
    clear: () => setShown(null),
    show: (second: number) => {
      const want = { url: urlAt(second), second };
      if (job.current.running) job.current.next = want;
      else if (shown?.url !== want.url) load(want);
    },
  };
}

export function LiquidFrameGrab({ movieId, runtimeSeconds, discCount, discs, bookmarks, customIcons, disabledIconIds, cast, onClose }: FrameScrubberProps) {
  const t = useTranslations("movies");
  const te = useTranslations("metaEdit");
  const tp = useTranslations("personalMetadata");
  const client = useQueryClient();
  const noteId = useId();
  const [disc, setDisc] = useState(1);
  const [at, setAt] = useState(0);
  const [typing, setTyping] = useState<string | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [icon, setIcon] = useState("bookmark");
  const [tags, setTags] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [actor, setActor] = useState("");
  const [toast, setToast] = useState<{ text: string; ok: boolean } | null>(null);
  const [flash, setFlash] = useState(0);
  const dragging = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const runtime = (discCount > 1 && discs?.find((d) => d.discNumber === disc)?.runtimeSeconds) || runtimeSeconds;
  const frameUrl = (s: number, width: number) => `/api/movies/${movieId}/frame?t=${Math.round(s)}&disc=${disc}&maxWidth=${width}`;
  const frame = useFrame((s) => frameUrl(s, 960));
  const marks = bookmarks.filter((b) => (b.discNumber || 1) === disc);
  const off = new Set(disabledIconIds);
  const pct = (s: number) => (runtime > 0 ? Math.min(s / runtime, 1) * 100 : 0);

  const seek = (s: number) => {
    const n = Math.round(Math.min(Math.max(s, 0), runtime));
    setAt(n);
    frame.show(n);
  };
  const say = (text: string, ok: boolean) => {
    clearTimeout(timer.current);
    setToast({ text, ok });
    timer.current = setTimeout(() => setToast(null), ok ? 2000 : 3500);
  };
  const picture = async (width: number) => (await fetchOk(frameUrl(at, width))).blob();

  const bookmark = useMutation({
    mutationFn: async () => {
      const body = new FormData();
      body.append("timestampSeconds", String(at));
      body.append("discNumber", String(disc));
      body.append("iconType", icon);
      if (tags.length) body.append("tags", JSON.stringify(tags));
      if (note.trim()) body.append("note", note.trim());
      body.append("thumbnail", await picture(960), "frame.jpg");
      await fetchOk(`/api/movies/${movieId}/bookmarks`, { method: "POST", body });
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ["movie-bookmarks", movieId] });
      setIcon("bookmark");
      setTags([]);
      setNote("");
      say(t("bookmarkAdded"), true);
    },
    onError: () => say(t("bookmarkSaveFailed"), false),
  });
  const screenshot = useMutation({
    mutationFn: async () => {
      const body = new FormData();
      body.append("file", await picture(1920), "screenshot.jpg");
      await fetchOk(`/api/people/${actor}/gallery`, { method: "POST", body });
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ["person-gallery", actor] });
      say(t("screenshotSaved"), true);
    },
    onError: () => say(t("screenshotFailed"), false),
  });
  const ready = !!frame.shown && !frame.failed;
  const addBookmark = () => {
    if (!ready || bookmark.isPending) return;
    setFlash((n) => n + 1);
    bookmark.mutate();
  };

  const secondAt = (e: PointerEvent<HTMLElement>) => {
    const b = e.currentTarget.getBoundingClientRect();
    return ((e.clientX - b.left) / b.width) * runtime;
  };
  const railKey = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const step = e.shiftKey ? 10 : 1;
    const to = {
      ArrowRight: at + step,
      ArrowUp: at + step,
      ArrowLeft: at - step,
      ArrowDown: at - step,
      PageUp: at + 60,
      PageDown: at - 60,
      Home: 0,
      End: runtime,
    }[e.key];
    if (to !== undefined) {
      e.preventDefault();
      seek(to);
    } else if (e.key === "Enter") {
      e.preventDefault();
      addBookmark();
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        aria-describedby={undefined}
        className="mt-grab gap-0 p-0"
        onKeyDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          (e.currentTarget as HTMLElement).querySelector<HTMLElement>("[role=slider]")?.focus({ preventScroll: true });
          seek(0);
        }}
        onEscapeKeyDown={(e) => {
          if (document.activeElement?.matches('[aria-expanded="true"]')) e.preventDefault();
        }}
      >
        <div className="mt-grab-main">
          <div className="mt-grab-frame">
            {frame.shown ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={frame.shown.url} alt={te("frameAt", { time: clock(frame.shown.second) })} />
            ) : (
              !frame.busy && (
                <span className="mt-art-blank">
                  <ImageOff />
                  {te("noFrame")}
                </span>
              )
            )}
            {frame.busy && <Loader2 className="mt-grab-spin" aria-label={t("scrubberLoading")} />}
            {flash > 0 && <i key={flash} className="mt-grab-flash" />}
          </div>
          <div className="mt-grab-line">
            <input
              className="mt-grab-time"
              aria-label={t("jumpToTime")}
              title={t("jumpToTime")}
              value={typing ?? clock(at)}
              onFocus={(e) => {
                setTyping(clock(at));
                const el = e.currentTarget;
                requestAnimationFrame(() => el.select());
              }}
              onChange={(e) => setTyping(e.target.value)}
              onBlur={() => {
                const s = parseClock(typing ?? "");
                if (s !== null && s !== at) seek(s);
                setTyping(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.currentTarget.blur();
              }}
            />
            <div
              role="slider"
              tabIndex={0}
              aria-label={te("timeline")}
              aria-valuemin={0}
              aria-valuemax={Math.round(runtime)}
              aria-valuenow={at}
              aria-valuetext={clock(at)}
              className="mt-tube"
              style={{ "--at": `${pct(at)}%` } as CSSProperties}
              onPointerDown={(e) => {
                if (e.button !== 0) return;
                dragging.current = true;
                try {
                  e.currentTarget.setPointerCapture(e.pointerId);
                } catch {}
                seek(secondAt(e));
              }}
              onPointerMove={(e) => {
                const s = secondAt(e);
                setHover(Math.min(Math.max(s, 0), runtime));
                if (dragging.current) seek(s);
              }}
              onPointerUp={() => (dragging.current = false)}
              onPointerCancel={() => (dragging.current = false)}
              onPointerLeave={() => setHover(null)}
              onKeyDown={railKey}
            >
              <span className="mt-tube-fill" />
              {marks.map((b) => (
                <Mark key={b.id} at={pct(b.timestampSeconds)} iconType={b.iconType} custom={customIcons} title={`${clock(b.timestampSeconds)}${b.note ? `  ${b.note}` : ""}`} onPick={() => seek(b.timestampSeconds)} />
              ))}
              <b className="mt-tube-head" />
              {hover !== null && (
                <span className="mt-tube-tip" style={{ left: `${pct(hover)}%` }}>
                  {clock(hover)}
                </span>
              )}
            </div>
            <span className="mt-grab-end">{clock(runtime)}</span>
          </div>
        </div>

        <div className="mt-grab-side">
          <DialogTitle className="pr-10">{t("bookmarkMode")}</DialogTitle>
          {discCount > 1 && discs && (
            <GlassSegmented
              variant="quiet"
              size="sm"
              className="self-start"
              label={t("discs")}
              value={String(disc)}
              onChange={(v) => {
                setDisc(Number(v));
                setAt(0);
                frame.clear();
              }}
              items={discs.map((d) => ({ value: String(d.discNumber), label: d.label || `${t("disc")} ${d.discNumber}` }))}
            />
          )}
          <div className="mt-icons" role="radiogroup" aria-label={t("bookmarkType")}>
            {BUILTIN_BOOKMARK_ICONS.filter((b) => !off.has(b.id)).map((b) => (
              <button key={b.id} type="button" role="radio" aria-checked={icon === b.id} className="focus-ring" style={{ "--ink": b.hexColor } as CSSProperties} onClick={() => setIcon(b.id)}>
                <b.icon />
                <span>{tp(`builtinIcon_${b.id}`)}</span>
              </button>
            ))}
            {customIcons
              .filter((c) => !off.has(c.id))
              .map((c) => (
                <button key={c.id} type="button" role="radio" aria-checked={icon === c.id} className="focus-ring" style={{ "--ink": c.dotColor ?? "#fff" } as CSSProperties} onClick={() => setIcon(c.id)}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={resolveImageSrc(c.imagePath)} alt="" />
                  <span>{c.label}</span>
                </button>
              ))}
          </div>
          <ChipField label={t("bookmarkTags")} values={tags} onChange={setTags} />
          <div className="mt-field">
            <div className="mt-field-top">
              <label htmlFor={noteId}>{t("bookmarkNote")}</label>
            </div>
            <textarea id={noteId} rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
          <Button size="lg" disabled={!ready || bookmark.isPending} onClick={addBookmark}>
            {bookmark.isPending ? <Loader2 className="animate-spin" /> : <Bookmark />}
            {t("addBookmark")}
          </Button>
          {!!cast?.length && (
            <div className="mt-shot">
              <Select value={actor} onValueChange={setActor}>
                <SelectTrigger aria-label={t("selectActor")} className="min-w-0 flex-1">
                  <SelectValue placeholder={t("selectActor")} />
                </SelectTrigger>
                <SelectContent position="popper" align="start" className="max-h-80">
                  {cast.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      <Face name={p.name} photo={p.photoPath} />
                      {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                variant="outline"
                disabled={!ready || !actor || screenshot.isPending}
                title={t("screenshotToGallery")}
                onClick={() => {
                  setFlash((n) => n + 1);
                  screenshot.mutate();
                }}
              >
                {screenshot.isPending ? <Loader2 className="animate-spin" /> : <Camera />}
                {te("toGallery")}
              </Button>
            </div>
          )}
        </div>
        <GlassToast visible={!!toast} success={toast?.ok} position="top" className="!absolute z-[100]">
          {toast?.text}
        </GlassToast>
      </DialogContent>
    </Dialog>
  );
}

function Mark({ at, iconType, custom, title, onPick }: {
  at: number;
  iconType?: string;
  custom: FrameScrubberProps["customIcons"];
  title: string;
  onPick: () => void;
}) {
  const own = custom.find((c) => c.id === iconType);
  const builtin = getBuiltinIcon(iconType || "bookmark") ?? BUILTIN_BOOKMARK_ICONS[0];
  const Icon = builtin.icon;
  return (
    <button
      type="button"
      tabIndex={-1}
      className="mt-bead"
      title={title}
      aria-label={title}
      style={{ left: `${at}%`, "--ink": own ? (own.dotColor ?? "#fff") : builtin.hexColor } as CSSProperties}
      onPointerDown={(e) => {
        e.stopPropagation();
        onPick();
      }}
    >
      {own ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={resolveImageSrc(own.imagePath)} alt="" />
      ) : (
        <Icon />
      )}
    </button>
  );
}
