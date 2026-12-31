"use client";

import { startTransition, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { glassMoved } from "@/liquid/glass-registry";
import { comesBack, glide, glideIntoView, overlayOpen } from "@/liquid/scene";
import { useLiquidStage } from "@/liquid/stage/liquid-stage";

// How a page with a first screen and sections below behaves, for films and shows.

/** Room for the header above a section, rem. */
const HEAD = 5.6;

/** Scroll to a section. */
export function goToSection(host: HTMLElement | null, part: string) {
  const el = host?.querySelector<HTMLElement>(`[data-section="${part}"]`);
  if (el) glideIntoView(el, HEAD * (parseFloat(getComputedStyle(document.documentElement).fontSize) || 16));
}

/** What is below the first screen waits until the picture has arrived, so opening stays smooth. */
export function useBelow(id: string) {
  const stage = useLiquidStage();
  const [below, setBelow] = useState(() => comesBack(id));
  const arrived = stage.status === "unsupported" || (stage.sceneReady && stage.sceneId === id);
  useEffect(() => {
    if (below || !arrived) return;
    const timer = setTimeout(() => startTransition(() => setBelow(true)), 180);
    return () => clearTimeout(timer);
  }, [below, arrived]);
  return below;
}

type Step = (dir: 1 | -1) => boolean;

/** Arrows step and walk through the strips, Enter plays, Esc goes back. */
export function usePageKeys(host: HTMLElement | null, step: Step, play: () => void) {
  const router = useRouter();
  const stage = useLiquidStage();
  const keys = (e: KeyboardEvent) => {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || overlayOpen()) return;
    const el = e.target as HTMLElement;
    if (el.closest("input, textarea, select, [contenteditable=true]")) return;
    const focused = el.closest<HTMLElement>("a, button, [tabindex='0']");
    const tile = el.closest("[data-tile]");
    const scroller = host?.querySelector<HTMLElement>("[data-scene-scroll]");
    switch (e.key) {
      case "ArrowLeft":
      case "ArrowRight":
        step(e.key === "ArrowRight" ? 1 : -1);
        break;
      case "ArrowDown":
      case "ArrowUp": {
        // the strips move the focus inside themselves; at their edge it comes here
        const lists = [...(host?.querySelectorAll<HTMLElement>("[role=list]") ?? [])].filter((l) => l.querySelector("[data-tile]"));
        const at = tile ? lists.findIndex((l) => l.contains(tile)) : -1;
        const to = e.key === "ArrowDown" ? at + 1 : at - 1;
        if (to >= lists.length) {
          if (scroller) glide(scroller, scroller.scrollHeight);
          break;
        }
        if (to < 0) {
          focused?.blur();
          if (scroller) glide(scroller, 0);
          break;
        }
        lists[to].querySelector<HTMLElement>("[data-tile][tabindex='0']")?.focus({ preventScroll: true });
        const part = lists[to].closest<HTMLElement>("[data-section]")?.dataset.section;
        if (part) goToSection(host, part);
        break;
      }
      case "PageDown":
      case "PageUp":
        if (scroller) glide(scroller, scroller.scrollTop + (e.key === "PageDown" ? 0.8 : -0.8) * scroller.clientHeight);
        break;
      case "Home":
      case "End":
        if (scroller) glide(scroller, e.key === "Home" ? 0 : scroller.scrollHeight);
        break;
      case "Enter":
      case " ":
        if (focused) return; // it has its own meaning there
        play();
        break;
      case "Escape":
        if (tile) focused?.blur();
        else if (history.length > 1) router.back(); // one step, like the button at the top
        else stage.back();
        break;
      default:
        return;
    }
    e.preventDefault();
  };
  const onKey = useRef(keys);
  useEffect(() => {
    onKey.current = keys;
  });
  useEffect(() => {
    const f = (e: KeyboardEvent) => onKey.current(e);
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, []);
}

/** Stepping while the bare picture is shown keeps it bare. */
let bareNext = false;

/**
 * Only the picture: the shell's controls go too, and stepping stays possible.
 * Call it before SceneFrame mounts, which listens for "any key ends it".
 */
export function useBare(step: Step) {
  const [bare, setBare] = useState(() => bareNext);
  useEffect(() => {
    bareNext = false;
  }, []);
  const end = useCallback(() => setBare(false), []);
  const show = useCallback(() => setBare(true), []);
  const onKey = useRef<(e: KeyboardEvent) => void>(() => {});
  useEffect(() => {
    onKey.current = (e) => {
      if (!bare || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      bareNext = true;
      if (!step(e.key === "ArrowRight" ? 1 : -1)) bareNext = false;
    };
  });
  useLayoutEffect(() => {
    const f = (e: KeyboardEvent) => onKey.current(e);
    window.addEventListener("keydown", f, true);
    return () => window.removeEventListener("keydown", f, true);
  }, []);
  useLayoutEffect(() => {
    if (!bare) return;
    const shell = [...document.querySelectorAll(".lq-header, .lq-tabs")];
    document.documentElement.dataset.bareStill = "";
    shell.forEach((el) => el.setAttribute("data-glass-hidden", ""));
    glassMoved();
    return () => {
      delete document.documentElement.dataset.bareStill;
      shell.forEach((el) => el.removeAttribute("data-glass-hidden"));
      glassMoved();
    };
  }, [bare]);
  return { bare, show, end };
}
