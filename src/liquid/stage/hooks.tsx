"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { TimelineMark } from "./marks";
import type { StageItem } from "./types";
import { getStage } from "./liquid-stage";

// Conveniences for detail pages. Everything here ends up in StageEngine.

/**
 * Lets the stage draw this item's picture where the element is, and lift it
 * onto the glass slab on hover / keyboard focus. Render a transparent link of
 * the right size and spread the ref onto it.
 */
export function useSceneTile<T extends HTMLElement>(item: StageItem | null, options?: { clip?: React.RefObject<HTMLElement | null>; scale?: number }) {
  const ref = useRef<T>(null);
  const clip = options?.clip;
  const scale = options?.scale;
  useEffect(() => {
    if (!ref.current || !item) return;
    return getStage().addSceneTile({ el: ref.current, item, clip: clip?.current ?? null, scale });
    // `version` covers every visible change; new object identity alone must not re-register
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item?.key, item?.version, item?.poster, item?.still, clip, scale]);
  return ref;
}

/** On the element that keeps the place of the whole picture of a page (an album's sleeve): the stage draws it there. */
export function useStageSleeve() {
  return useCallback((el: HTMLElement | null) => (el ? getStage().setSleeve(el) : undefined), []);
}

/** Page text the slab may slide over: it is cut away where the glass is. */
export function useUnderSlab<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => (ref.current ? getStage().addUnderText(ref.current) : undefined), []);
  return ref;
}

/** Progress of the picture, 0 (wall) → 1 (full screen), written to `--stage-p` on the element every frame. */
export function useStageProgress<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => getStage().onProgress((p) => ref.current?.style.setProperty("--stage-p", p.toFixed(3))), []);
  return ref;
}

export interface StageTimelineInput {
  /** Seconds. */
  duration: number;
  /** Seconds, or null for no liquid. */
  position: number | null;
  marks: readonly TimelineMark[];
  formatTime: (seconds: number) => string;
  /** Page not ready yet, or nothing to show. */
  disabled?: boolean;
}

/** The bookmark tube. See README, "Bookmark timeline". */
export function useStageTimeline({ duration, position, marks, formatTime, disabled }: StageTimelineInput) {
  const tube = useRef<HTMLElement | null>(null);
  const lens = useRef<HTMLDivElement | null>(null);
  const tip = useRef<HTMLDivElement | null>(null);
  const icons = useRef(new Map<string, HTMLElement>());
  const [active, setActive] = useState<string | null>(null);
  const [groups, setGroups] = useState<Record<string, number>>({});

  useEffect(() => {
    if (disabled || !tube.current) return;
    getStage().setTimeline({
      el: tube.current, duration, position, marks, formatTime,
      lens: () => lens.current,
      tip: () => tip.current,
      icon: (id) => icons.current.get(id) ?? null,
      onActive: setActive,
      onGroup: (id, count) => setGroups((g) => (g[id] === count ? g : { ...g, [id]: count })),
    });
  }, [disabled, duration, position, marks, formatTime]);
  useEffect(() => () => getStage().setTimeline(null), []);

  const tubeRef = useCallback((el: HTMLElement | null) => {
    tube.current = el;
  }, []);
  const lensRef = useCallback((el: HTMLDivElement | null) => {
    lens.current = el;
  }, []);
  const tipRef = useCallback((el: HTMLDivElement | null) => {
    tip.current = el;
  }, []);
  const iconRef = useCallback(
    (id: string) => (el: HTMLElement | null) => {
      if (el) icons.current.set(id, el);
      else icons.current.delete(id);
    },
    [],
  );
  const actions = useMemo(
    () => ({
      /** Keyboard selection; null hands control back to the pointer. */
      select: (id: string | null) => getStage().timeline.select(id),
      /** Light a bead without opening the lens. */
      light: (id: string | null) => getStage().timeline.light(id),
      /** Close the lens for a moment, e.g. right after a click started playback. */
      mute: (ms?: number) => getStage().timeline.mute(ms),
      /** Call right before adding this id to `marks`: the bead falls into the tube. */
      dropIn: (id: string) => getStage().timeline.dropIn(id),
      /** What a click on the tube means: a bead, or a time in seconds. */
      at: (clientX: number) => getStage().timelineAt(clientX),
    }),
    [],
  );
  return {
    tubeRef, lensRef, tipRef, iconRef,
    /** Mark whose content belongs in the lens right now. */
    active,
    /** Size of the crowd a bead stands for; show the number instead of its icon when > 1. */
    countOf: (id: string) => groups[id] ?? 1,
    ...actions,
  };
}
