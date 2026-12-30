"use client";

import { useEffect, useRef, type RefObject } from "react";
import type JASSUB from "jassub";
import type { PgsRenderer } from "libpgs";
import type { DrawnSubtitle } from "@/hooks/use-subtitles";

/**
 * Subtitles as their makers meant them, on a canvas of their own over the
 * video: ASS scripts by libass, Blu-ray pictures by libpgs, both in a worker.
 */
export function DrawnSubtitles({ subtitle, video, delay, fonts, onFail }: {
  subtitle: DrawnSubtitle;
  video: RefObject<HTMLVideoElement | null>;
  /** Seconds; positive = later. */
  delay: number;
  /** Where the fonts of this video are listed. */
  fonts: string;
  onFail: () => void;
}) {
  const ass = useRef<JASSUB | null>(null);
  const pgs = useRef<PgsRenderer | null>(null);
  const { kind, data } = subtitle;
  const latest = useRef({ data, delay });
  useEffect(() => {
    latest.current = { data, delay };
  });

  // The renderer stays while a stretch is replaced by the whole
  useEffect(() => {
    let gone = false;
    let canvas: HTMLCanvasElement | null = null;
    const element = video.current;
    if (!element) return;
    const fail = (error: unknown) => {
      if (gone) return;
      console.warn("[subtitles]", error);
      onFail();
    };
    if (kind === "pgs") {
      import("libpgs").then(({ PgsRenderer }) => {
        if (gone) return;
        canvas = document.createElement("canvas");
        canvas.className = "pl-drawn";
        element.after(canvas);
        pgs.current = new PgsRenderer({ video: element, canvas, workerUrl: new URL("libpgs/dist/libpgs.worker.js", import.meta.url).href, timeOffset: -latest.current.delay });
        // its own clock ticks four times a second, a quarter of a second late
        const tick = () => {
          if (gone) return;
          pgs.current?.renderAtTimestamp(element.currentTime - latest.current.delay);
          element.requestVideoFrameCallback?.(tick);
        };
        element.requestVideoFrameCallback?.(tick);
        return pgs.current.loadFromBuffer((latest.current.data as ArrayBuffer).slice(0));
      }).catch(fail);
    } else {
      const list = fetch(fonts).then((r) => (r.ok ? r.json() : null)).catch(() => null) as Promise<{ attached: string[]; fallback: string | null } | null>;
      Promise.all([import("jassub"), list]).then(async ([{ default: Jassub }, found]) => {
        if (gone) return;
        const at = (font: string) => `${location.origin}${fonts}&font=${encodeURIComponent(font)}`;
        const VENDOR = `${location.origin}/vendor/jassub`;
        const family = found?.fallback?.toLowerCase();
        const made = (ass.current = new Jassub({
          video: element,
          subContent: latest.current.data as string,
          fonts: found?.attached.map(at) ?? [],
          ...(family ? { availableFonts: { [family]: at("fallback") }, defaultFont: family } : {}),
          // see scripts/vendor-jassub.mjs
          workerUrl: `${VENDOR}/worker.js`,
          wasmUrl: `${VENDOR}/jassub-worker.wasm`,
          wasmWorkerUrl: `${VENDOR}/jassub-worker.js`,
          modernWasmUrl: `${VENDOR}/jassub-worker-modern.wasm`,
          modernWasmWorkerUrl: `${VENDOR}/jassub-worker-modern.js`,
          queryFonts: "local", // if this browser has been allowed to; never from the network
          timeOffset: -latest.current.delay,
        }));
        await made.ready;
        // over the picture, under the controls
        if (latest.current.data !== subtitle.data) await made.renderer.setTrack(latest.current.data as string);
      }).catch(fail);
    }
    return () => {
      gone = true;
      void ass.current?.destroy();
      ass.current = null;
      pgs.current?.dispose();
      pgs.current = null;
      canvas?.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `subtitle` changes below
  }, [kind, fonts, video, onFail]);

  useEffect(() => {
    if (kind === "pgs") void pgs.current?.loadFromBuffer((data as ArrayBuffer).slice(0)).catch(() => {});
    else if (ass.current?.renderer) void ass.current.renderer.setTrack(data as string).then(() => ass.current?.resize(true)).catch(() => {});
  }, [kind, data]);

  useEffect(() => {
    if (pgs.current) pgs.current.timeOffset = -delay;
    if (ass.current) {
      ass.current.timeOffset = -delay;
      if (ass.current.renderer) void ass.current.resize(true).catch(() => {});
    }
  }, [delay]);

  return null;
}
