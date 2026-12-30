"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocale } from "next-intl";
import { parseVtt, activeCuesAt, type VttCue } from "@/lib/webvtt";

export interface SubtitleTrack {
  id: string;
  source: "external" | "embedded";
  label: string;
  language: string | null;
  format: string;
  isDefault: boolean;
  isForced: boolean;
  kind: "text" | "ass" | "pgs";
  supported: boolean;
}

/** A subtitle that draws itself: an ASS script, or the pictures of a Blu-ray. */
export interface DrawnSubtitle {
  kind: "ass" | "pgs";
  data: string | ArrayBuffer;
}

const STRETCH = 120; // seconds fetched ahead of the whole

interface UseSubtitlesOptions {
  /** e.g. `/api/movies/${id}` — subtitles live at `${basePath}/subtitles` */
  basePath: string;
  currentDisc: number;
  getRealTime: () => number;
  /** While true (HLS server-side seek in flight) real time is unreliable — hide cues */
  seekingRef?: React.RefObject<boolean>;
  enabled?: boolean;
  /** Tracks can be drawn over the picture, not only written. */
  canDraw: boolean;
  /** Which part is wanted first; about is enough. */
  currentTime: number;
}

const OFF = "off";

/** "+0.5s" / "−1.0s" / "0.0s" */
export function formatSubtitleDelay(delay: number): string {
  const v = Math.abs(delay).toFixed(1);
  if (Math.abs(delay) < 0.05) return "0.0s";
  return `${delay > 0 ? "+" : "−"}${v}s`;
}
const EMPTY_CUES: VttCue[] = [];

function storageKey(basePath: string) {
  return `kubby-subtitle:${basePath}`;
}

function readStored(basePath: string): string | null {
  try {
    return localStorage.getItem(storageKey(basePath));
  } catch {
    return null;
  }
}

/** Pick the initial track: stored choice → forced → default → UI-locale match → first external → off */
function pickInitial(tracks: SubtitleTrack[], stored: string | null, locale: string): string {
  if (stored === OFF) return OFF;
  const supported = tracks.filter((t) => t.supported);
  if (stored && supported.some((t) => t.id === stored)) return stored;

  const forced = supported.find((t) => t.isForced);
  if (forced) return forced.id;
  const def = supported.find((t) => t.isDefault);
  if (def) return def.id;

  const ui = locale.toLowerCase().split("-")[0];
  const langMatches = supported.filter((t) => t.language && t.language.toLowerCase().split("-")[0] === ui);
  if (langMatches.length > 0) {
    if (ui === "zh") {
      const hans = langMatches.find((t) => t.language?.toLowerCase() === "zh-hans");
      if (hans) return hans.id;
    }
    return langMatches[0].id;
  }

  const external = supported.find((t) => t.source === "external");
  if (external) return external.id;
  return OFF;
}

export function useSubtitles({ basePath, currentDisc, getRealTime, seekingRef, enabled = true, canDraw, currentTime }: UseSubtitlesOptions) {
  const locale = useLocale();

  const { data: found } = useQuery<SubtitleTrack[]>({
    queryKey: ["subtitles", basePath, currentDisc],
    queryFn: async () => {
      const r = await fetch(`${basePath}/subtitles?disc=${currentDisc}`);
      if (!r.ok) throw new Error("Failed to fetch subtitles");
      return r.json();
    },
    enabled,
    retry: false,
  });

  const tracks = useMemo(() => (found ?? []).map((t) => (t.kind === "pgs" && !canDraw ? { ...t, supported: false } : t)), [found, canDraw]);

  // Explicit user choice (null = not chosen yet → derive from pickInitial)
  const [userChoice, setUserChoice] = useState<string | null>(null);
  const [delay, setDelay] = useState(0);

  const selectedId = useMemo(() => {
    if (tracks.length === 0) return OFF;
    const choice = userChoice ?? readStored(basePath);
    if (userChoice === OFF) return OFF;
    // A choice that doesn't exist on this disc falls through to auto-pick
    return pickInitial(tracks, choice, locale);
  }, [tracks, userChoice, basePath, locale]);

  const select = useCallback((id: string) => {
    setUserChoice(id);
    try {
      localStorage.setItem(storageKey(basePath), id);
    } catch { /* storage unavailable */ }
  }, [basePath]);

  const selectedTrack = tracks.find((t) => t.id === selectedId) ?? null;

  // Drawing can fail (no WebAssembly, a broken script): then the words alone
  const [undrawable, setUndrawable] = useState<string | null>(null);
  const kind = selectedTrack?.supported ? selectedTrack.kind : null;
  const draws = canDraw && !!kind && kind !== "text" && undrawable !== `${basePath}:${selectedId}`;
  const on = enabled && !!selectedTrack?.supported && (kind !== "pgs" || draws);

  const load = async (part: string): Promise<{ cues: VttCue[]; drawn: DrawnSubtitle | null }> => {
    const r = await fetch(`${basePath}/subtitles/${encodeURIComponent(selectedId)}?disc=${currentDisc}${draws ? "&raw=1" : ""}${part}`);
    if (!r.ok) throw new Error("Failed to fetch subtitle track");
    if (r.status === 204) return { cues: EMPTY_CUES, drawn: null };
    if (!draws) return { cues: parseVtt(await r.text()), drawn: null };
    return { cues: EMPTY_CUES, drawn: kind === "ass" ? { kind: "ass", data: await r.text() } : { kind: "pgs", data: await r.arrayBuffer() } };
  };

  const { data: whole, isLoading, error } = useQuery({
    queryKey: ["subtitle", basePath, currentDisc, selectedId, draws],
    queryFn: () => load(""),
    enabled: on,
    staleTime: Infinity,
    gcTime: 60_000,
    structuralSharing: false,
    retry: 1,
  });
  // All of an embedded track means reading the whole file. What is said now does not wait for that.
  const stretch = Math.floor(currentTime / STRETCH);
  const { data: part } = useQuery({
    queryKey: ["subtitle", basePath, currentDisc, selectedId, draws, stretch],
    queryFn: () => load(`&from=${Math.max(0, stretch * STRETCH - 10)}&for=${STRETCH + 20}`),
    enabled: on && isLoading && selectedTrack?.source === "embedded",
    staleTime: Infinity,
    gcTime: 60_000,
    structuralSharing: false,
    // the stretch before stays up, one of another track or episode does not
    placeholderData: (old, query) => (query?.queryKey.slice(0, 5).join() === ["subtitle", basePath, currentDisc, selectedId, draws].join() ? old : undefined),
    retry: false,
  });
  const loaded = whole ?? part;
  const cues = loaded?.cues ?? EMPTY_CUES;
  const drawn = draws ? (loaded?.drawn ?? null) : null;
  const drawingFailed = useCallback(() => setUndrawable(`${basePath}:${selectedId}`), [basePath, selectedId]);

  // rAF loop: only re-render when the set of active cues changes
  const [activeLines, setActiveLines] = useState<string[]>([]);
  const activeKeyRef = useRef("");
  const delayRef = useRef(delay);
  useEffect(() => {
    delayRef.current = delay;
  }, [delay]);

  useEffect(() => {
    const apply = (key: string, lines: string[]) => {
      if (key === activeKeyRef.current) return;
      activeKeyRef.current = key;
      setActiveLines(lines);
    };
    if (selectedId === OFF || cues.length === 0) {
      apply("", []);
      return;
    }
    let frame = 0;
    const tick = () => {
      if (seekingRef?.current) {
        apply("", []);
      } else {
        // Positive delay = subtitles appear later (mpv sub-delay convention)
        const t = getRealTime() - delayRef.current;
        const active = activeCuesAt(cues, t);
        apply(active.map((c) => `${c.start}:${c.end}:${c.text}`).join("|"), active.map((c) => c.text));
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [selectedId, cues, getRealTime, seekingRef]);

  return {
    tracks,
    selectedId,
    selectedTrack,
    select,
    activeLines,
    drawn,
    drawingFailed,
    isLoading: isLoading && !part && !!selectedTrack?.supported,
    error: error as Error | null,
    delay,
    setDelay,
  };
}
