"use client";

import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { useIsMobile } from "@/hooks/use-mobile";
import { resolveImageSrc } from "@/lib/image-utils";
import { getStage, useLiquidStage } from "@/liquid/stage/liquid-stage";
import { useUnderSlab } from "@/liquid/stage/hooks";
import { glide, glideTarget, stopGlide } from "./glide";
import styles from "./scene.module.css";

/** Scroll positions of pages that were left for another page, for the way back. */
const kept = new Map<string, number>();
let popped = -Infinity;
/** This page is on the way back and was scrolled: it needs its full height at once. */
export const comesBack = (id: string) => performance.now() - popped < 3000 && kept.has(id);
if (typeof window !== "undefined") window.addEventListener("popstate", () => (popped = performance.now()));

/** True while something on top of the page should get the keyboard instead. The closed menu stays in the page, inert. */
export const overlayOpen = () =>
  document.documentElement.dataset.book === "open" ||
  !!document.querySelector('[role="dialog"]:not([data-glass-hidden], [inert]), [role="alertdialog"], [role="menu"]');

interface FrameProps {
  children: ReactNode;
  /** Id of this page's picture: the words wait until the stage shows it. */
  id: string;
  /** False keeps the page hidden, e.g. while playback starts. */
  ready?: boolean;
  /** Show the bare picture; any click or Esc ends it. */
  bare?: boolean;
  onBareEnd?: () => void;
  /** Picture for browsers without WebGL2 (API path). */
  fallback?: string | null;
  /** Desktop too: a first screen, and more below it. */
  scroll?: boolean;
}

/**
 * The page in front of the stage's picture. Desktop: fixed areas, or with
 * `scroll` a first screen and sections below. Phone: one column. Whatever
 * scrolls over the picture dims it.
 */
export function SceneFrame({ children, id, ready = true, bare = false, onBareEnd, fallback, scroll = false }: FrameProps) {
  const { view, sceneId, sceneReady, status } = useLiquidStage();
  const phone = useIsMobile();
  const root = useRef<HTMLDivElement>(null);
  const flat = status === "unsupported";
  const leaving = view === "wall" && !flat;
  const shown = ((sceneReady && sceneId === id) || flat) && ready && !bare && !leaving;

  useEffect(() => {
    const el = root.current;
    if (!el || !(phone || scroll)) return;
    const dim = () => getStage().setDim(Math.min(1, Math.max(0, el.scrollTop / (el.clientHeight * 0.55))));
    dim();
    el.addEventListener("scroll", dim, { passive: true });
    return () => {
      el.removeEventListener("scroll", dim);
      getStage().setDim(0);
    };
  }, [phone, scroll]);

  // the wheel, on the main thread: see glide.ts
  useEffect(() => {
    const el = root.current;
    if (!el || phone || !scroll) return;
    const wheel = (e: WheelEvent) => {
      if (e.defaultPrevented || e.ctrlKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      // an opened text scrolls by itself until it reaches its end
      const own = (e.target as HTMLElement).closest<HTMLElement>("[data-own-scroll]");
      if (own && own.scrollHeight > own.clientHeight + 1 && (e.deltaY > 0 ? own.scrollTop + own.clientHeight < own.scrollHeight - 1 : own.scrollTop > 0)) return;
      e.preventDefault();
      glide(el, glideTarget(el) + (e.deltaMode === 1 ? e.deltaY * 32 : e.deltaY) * 1.3, 55);
    };
    const grab = () => stopGlide(el);
    el.addEventListener("wheel", wheel, { passive: false });
    el.addEventListener("pointerdown", grab, { passive: true });
    return () => {
      el.removeEventListener("wheel", wheel);
      el.removeEventListener("pointerdown", grab);
      stopGlide(el);
    };
  }, [phone, scroll]);

  // back from the player or from a person: where it was left
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const to = performance.now() - popped < 3000 ? (kept.get(id) ?? 0) : 0;
    kept.delete(id);
    let last = to;
    let ro: ResizeObserver | null = null;
    if (to > 0) {
      // the sections fill in one by one
      const reach = () => {
        el.scrollTop = to;
        if (el.scrollTop >= to - 1) ro?.disconnect();
      };
      ro = new ResizeObserver(reach);
      for (const c of el.children) ro.observe(c);
      reach();
    }
    const giveUp = () => ro?.disconnect();
    const note = () => (last = el.scrollTop);
    const late = setTimeout(giveUp, 2500);
    el.addEventListener("wheel", giveUp, { passive: true });
    el.addEventListener("touchstart", giveUp, { passive: true });
    el.addEventListener("scroll", note, { passive: true });
    return () => {
      clearTimeout(late);
      giveUp();
      el.removeEventListener("wheel", giveUp);
      el.removeEventListener("touchstart", giveUp);
      el.removeEventListener("scroll", note);
      if (last > 0 && getStage().getSnapshot().view !== "wall") kept.set(id, last);
    };
  }, [id]);

  useEffect(() => {
    if (!bare) return;
    void getStage().setScrim(0);
    const key = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopImmediatePropagation();
      onBareEnd?.();
    };
    window.addEventListener("keydown", key, true);
    return () => {
      window.removeEventListener("keydown", key, true);
      void getStage().setScrim(1);
    };
  }, [bare, onBareEnd]);

  return (
    <>
      {flat && fallback && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={resolveImageSrc(fallback, 1920)} alt="" className={styles.fallback} data-bare={bare || undefined} />
      )}
      <div
        ref={root}
        data-scene-scroll
        data-glass-hidden={!shown || undefined}
        className={styles.frame}
        data-shown={shown || undefined}
        data-scroll={scroll || undefined}
        data-leaving={leaving || undefined}
        inert={!shown}
      >
        {children}
      </div>
      {bare && <div className={styles.bare} onClick={onBareEnd} />}
    </>
  );
}

/** Title, facts and text: bottom-aligned column on the left. */
export function SceneLead({ children, className }: { children: ReactNode; className?: string }) {
  const under = useUnderSlab<HTMLDivElement>();
  return (
    <div ref={under} className={cn(styles.lead, className)}>
      {children}
    </div>
  );
}

/** What sits on the right, on the same axis as the controls below it. */
export const SceneSide = ({ children, className }: { children: ReactNode; className?: string }) => <div className={cn(styles.side, className)}>{children}</div>;

/** Tabs and the strip under them. */
export const SceneFoot = ({ children, className }: { children: ReactNode; className?: string }) => <div className={cn(styles.foot, className)}>{children}</div>;

export function SceneTabs({ children, className }: { children: ReactNode; className?: string }) {
  const under = useUnderSlab<HTMLDivElement>();
  return (
    <div ref={under} className={cn(styles.tabs, className)}>
      {children}
    </div>
  );
}

/** Bottom right: previous / play / next and the like. */
export const SceneControls = ({ children, className }: { children: ReactNode; className?: string }) => <div className={cn(styles.controls, className)}>{children}</div>;
