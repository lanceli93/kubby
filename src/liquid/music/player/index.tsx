"use client";

import { useEffect, useLayoutEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { useMusicPlayer } from "@/providers/music-player-provider";
import { glassMoved } from "../../glass-registry";
import { shellRoute } from "../../shell/routes";
import { Full } from "./full";
import { useLyrics } from "./lyrics";
import { Pill } from "./pill";
import { closeFull, dropFull, useFullOpen } from "./view";
import "./classic.css";

const useIsoLayoutEffect = typeof window === "undefined" ? () => undefined : useLayoutEffect;
const LEAVE_MS = 170;

/** Everything one sees of the music player, on every page. Sound and queue live in the provider. */
export function MusicPlayer() {
  const pathname = usePathname();
  const { currentTrack, queue, index, toggle } = useMusicPlayer();
  const open = useFullOpen();
  // The last track stays on screen while the player leaves.
  const [track, setTrack] = useState(currentTrack);
  if (currentTrack && currentTrack !== track) setTrack(currentTrack);
  const [full, setFull] = useState<null | "moving" | "there">(null);
  if (open && currentTrack && full === null) setFull("moving");
  if (!open && full === "there") setFull("moving");
  const lyrics = useLyrics(track?.id, queue[index + 1]?.id);

  const gone = !currentTrack;
  const shown = !!track && !shellRoute(pathname, null).bare; // video and photos have the screen to themselves
  const room = shown && !gone;

  useEffect(() => {
    if (!gone) return;
    closeFull();
    const id = setTimeout(() => {
      setTrack(null);
      setFull(null);
    }, LEAVE_MS);
    return () => clearTimeout(id);
  }, [gone]);
  useEffect(() => dropFull, [pathname]);

  // --np-space (liquid.css): pages lift what they keep at the bottom by it.
  useIsoLayoutEffect(() => {
    if (!room) return;
    document.documentElement.dataset.np = "";
    glassMoved();
    return () => {
      delete document.documentElement.dataset.np;
      glassMoved();
    };
  }, [room]);

  // The space bar is free on the music pages; everywhere else it has a meaning.
  const ours = room && !open && /^\/music(\/|$)/.test(pathname);
  useEffect(() => {
    if (!ours) return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== " " || e.repeat || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if ((e.target as Element).closest?.("input, textarea, select, button, a, [role=button], [role=slider], [role=menuitem], [contenteditable], [tabindex='0']")) return;
      if (document.querySelector("[role=dialog], [role=alertdialog], [role=menu]")) return;
      e.preventDefault();
      toggle();
    };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [ours, toggle]);

  if (!shown) return null;
  return (
    <>
      <Pill track={track} away={full === "there" || (gone && full !== null)} gone={gone} />
      {full && <Full track={track} lyrics={lyrics} open={open && !gone} onThere={() => setFull("there")} onGone={() => setFull(null)} />}
    </>
  );
}
