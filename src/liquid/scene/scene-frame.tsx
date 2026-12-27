"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { useIsMobile } from "@/hooks/use-mobile";
import { resolveImageSrc } from "@/lib/image-utils";
import { getStage, useLiquidStage } from "@/liquid/stage/liquid-stage";
import { useUnderSlab } from "@/liquid/stage/hooks";
import styles from "./scene.module.css";

/** True while something on top of the page should get the keyboard instead. */
export const overlayOpen = () =>
  document.documentElement.dataset.book === "open" ||
  !!document.querySelector('[role="dialog"]:not([data-glass-hidden]), [role="alertdialog"], [role="menu"]');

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
}

/**
 * The page in front of the stage's picture. Desktop: fixed areas, no scrolling.
 * Phone: one column that scrolls over the picture and dims it.
 */
export function SceneFrame({ children, id, ready = true, bare = false, onBareEnd, fallback }: FrameProps) {
  const { view, sceneId, sceneReady, status } = useLiquidStage();
  const phone = useIsMobile();
  const root = useRef<HTMLDivElement>(null);
  const flat = status === "unsupported";
  const leaving = view === "wall" && !flat;
  const shown = ((sceneReady && sceneId === id) || flat) && ready && !bare && !leaving;

  useEffect(() => {
    const el = root.current;
    if (!el || !phone) return;
    const dim = () => getStage().setDim(Math.min(1, Math.max(0, el.scrollTop / (el.clientHeight * 0.55))) * 0.8);
    dim();
    el.addEventListener("scroll", dim, { passive: true });
    return () => {
      el.removeEventListener("scroll", dim);
      getStage().setDim(0);
    };
  }, [phone]);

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
