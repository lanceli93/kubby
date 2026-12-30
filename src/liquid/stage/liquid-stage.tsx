"use client";

import { useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { usePathname, useRouter } from "next/navigation";
import { DOMAINS, isScenePath, isWallPath, sceneHref, stageDomain } from "../domains";
import { StageEngine } from "./engine";
import type { Rect } from "./math";
import type { StageItem, StageScene, StageSnapshot } from "./types";

// React side of the stage: the canvas in the layout, route awareness, and the
// hooks pages use. See README.md for the lifecycle.

const OFF: StageSnapshot = { status: "off", view: "none", sceneId: null, sceneReady: false };

let engine: StageEngine | null = null;
/** The one engine. Client only. */
export const getStage = () => {
  if (!engine) {
    engine = new StageEngine();
    if (process.env.NODE_ENV !== "production") (window as unknown as { __stage: StageEngine }).__stage = engine; // for scripts and the console
  }
  return engine;
};

export { isWallPath, sceneHref };

/** How many history entries lie between this page and the wall it was opened from. */
const DEPTH_KEY = "kubby-stage-depth";
const depth = {
  get: () => Number(sessionStorage.getItem(DEPTH_KEY) ?? 0),
  set: (n: number) => sessionStorage.setItem(DEPTH_KEY, String(Math.max(0, n))),
};

let owners = 0; // detail pages that currently declare a picture
let lastPress = 0; // pointer presses inside the page
let here = ""; // path of the page on screen
let popped = false; // the navigation under way came from back / forward

/** True while the current page was reached with back / forward. */
export const arrivedByHistory = () => popped;

const canHover = () => matchMedia("(hover: hover)").matches;
/** After the keyboard or browser back, leave the slab on the tile so it is easy to find; after a click, don't. */
const holdSlab = () => canHover() && performance.now() - lastPress > 500;

export function LiquidStageProvider({ children }: { children: React.ReactNode }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const pathname = usePathname();
  const status = useStageSnapshot().status;

  useEffect(() => (canvas.current ? getStage().attach(canvas.current) : undefined), []);

  useEffect(() => {
    let settle = 0;
    const press = () => {
      lastPress = performance.now();
    };
    // the URL is already the new one here, one React render ahead of the page
    const pop = () => {
      popped = true;
      clearTimeout(settle); // a step within the same page changes no path, so nothing else would end it
      settle = window.setTimeout(() => (popped = false), 1400);
      if (isWallPath(location.pathname)) {
        depth.set(0);
        getStage().keepWallOf(stageDomain(location.pathname));
        getStage().closeToWall(holdSlab());
      } else if (isScenePath(here) && isScenePath(location.pathname)) depth.set(depth.get() - 1); // not when leaving the player
    };
    window.addEventListener("pointerdown", press, true);
    window.addEventListener("popstate", pop);
    return () => {
      clearTimeout(settle);
      window.removeEventListener("pointerdown", press, true);
      window.removeEventListener("popstate", pop);
    };
  }, []);

  useEffect(() => {
    here = pathname;
    const stage = getStage();
    const wall = isWallPath(pathname);
    const scene = isScenePath(pathname);
    if (wall || scene) stage.keepWallOf(stageDomain(pathname));
    stage.setWanted(wall || scene);
    if (wall) stage.closeToWall(holdSlab());
    const settle = setTimeout(() => {
      popped = false;
      if (scene && !owners) stage.setWanted(false); // a page that does not use the stage
    }, 1400);
    return () => clearTimeout(settle);
  }, [pathname]);

  return (
    <>
      <canvas
        ref={canvas}
        aria-hidden
        data-stage-canvas={status}
        className="pointer-events-none fixed inset-0 h-full w-full"
        style={{ zIndex: 0, opacity: status === "on" && (isWallPath(pathname) || isScenePath(pathname)) ? 1 : 0, transition: "opacity .18s" }}
      />
      {children}
    </>
  );
}

export function useStageSnapshot(): StageSnapshot {
  return useSyncExternalStore(
    (cb) => getStage().subscribe(cb),
    () => getStage().getSnapshot(),
    () => OFF,
  );
}

export interface LiquidStage extends StageSnapshot {
  engine: () => StageEngine;
  /** Back to the wall this page was opened from (or home). */
  back: () => void;
  /** Previous / next item of that wall; false at the ends or without a wall. */
  step: (dir: 1 | -1) => boolean;
  neighbours: () => { prev: StageItem | null; next: StageItem | null };
  /** Go to another detail page with a card growing out of `from`. */
  open: (scene: StageScene, from?: HTMLElement | null) => void;
}

export function useLiquidStage(): LiquidStage {
  const snap = useStageSnapshot();
  const router = useRouter();
  const actions = useMemo(() => {
    const step = (dir: 1 | -1) => {
      const stage = getStage();
      const to = stage.neighbours()[dir > 0 ? "next" : "prev"];
      if (!to) return false;
      stage.travel(sceneOf(to), "slide", dir);
      router.replace(sceneHref(to));
      return true;
    };
    return {
      engine: getStage,
      back: () => {
        const n = depth.get();
        getStage().closeToWall(holdSlab());
        if (n > 0 && history.length > n) history.go(-n);
        else router.push(DOMAINS[stageDomain(location.pathname) ?? "cinema"].home);
      },
      step,
      neighbours: () => getStage().neighbours(),
      open: (scene: StageScene, from?: HTMLElement | null) => {
        const stage = getStage();
        const box = from?.getBoundingClientRect();
        const rect: Rect | null = from && box ? (stage.sceneTileRect(from) ?? { x: box.x, y: box.y, w: box.width, h: box.height }) : null;
        stage.travel(scene, rect ? "card" : "fade", 1, rect);
        depth.set(depth.get() + 1);
        router.push(sceneHref(scene));
      },
    };
  }, [router]);
  return { ...snap, ...actions };
}

export const sceneOf = (i: StageItem): StageScene => ({
  id: i.id, kind: i.kind, still: i.behind ?? i.still, poster: i.poster, blur: i.blur, rating: i.rating,
});

/** Called by the wall right before it navigates to a detail page. */
export const markOpenedFromWall = () => depth.set(1);

/**
 * A detail page declares its picture. Pass null while the data is loading; the
 * card that opened the page keeps going meanwhile.
 */
export function useStageScene(scene: StageScene | null): StageSnapshot {
  const snap = useStageSnapshot();
  useEffect(() => {
    owners++;
    getStage().setWanted(true);
    return () => {
      owners--;
    };
  }, []);
  const id = scene?.id;
  const kind = scene?.kind;
  const still = scene?.still ?? null;
  const poster = scene?.poster ?? null;
  const blur = scene?.blur ?? null;
  const rating = scene?.rating ?? null;
  const scrim = scene?.scrim;
  useEffect(() => {
    if (id && kind) getStage().showScene({ id, kind, still, poster, blur, rating, scrim });
  }, [id, kind, still, poster, blur, rating, scrim]);
  return snap;
}
