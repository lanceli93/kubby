"use client";

import { useState } from "react";
import { CheckCheck, CheckCircle, Globe, Info, MonitorPlay, Play, RotateCcw, Star } from "lucide-react";
import { useTranslations } from "next-intl";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { Player } from "@/lib/external-player";
import { halfway } from "./episodes";
import type { Episode } from "./types";

export interface EpisodeRequest {
  episode: Episode;
  /** Viewport px; the menu opens here. */
  x: number;
  y: number;
}

interface Props {
  request: EpisodeRequest | null;
  onClose: () => void;
  /** The player episodes open in, and the one to offer for just this once. */
  player: Player;
  other: Player | null;
  onPlay: (e: Episode, player?: Player, from?: number) => void;
  onWatched: (e: Episode, on: boolean) => void;
  /** This one and all before it. */
  onUpTo: (e: Episode) => void;
  onRate: (e: Episode) => void;
  onInfo: (e: Episode) => void;
}

/** Right-click and "more" menu of an episode. */
export function EpisodeMenu({ request, onClose, player, other, onPlay, onWatched, onUpTo, onRate, onInfo }: Props) {
  const t = useTranslations("show");
  const td = useTranslations("detail");
  const tm = useTranslations("movies");
  const tw = useTranslations("wall");
  const to = useTranslations("openWith");
  // keep the last request while the menu animates out
  const [shown, setShown] = useState<EpisodeRequest | null>(null);
  if (request && request !== shown) setShown(request);
  const e = shown?.episode;
  return (
    <DropdownMenu open={!!request} onOpenChange={(o) => !o && onClose()} modal={false}>
      <DropdownMenuTrigger asChild>
        <span aria-hidden tabIndex={-1} className="pointer-events-none fixed h-0 w-0" style={{ left: shown?.x ?? 0, top: shown?.y ?? 0 }} />
      </DropdownMenuTrigger>
      {e && (
        <DropdownMenuContent align="start" sideOffset={4} className="w-56" onCloseAutoFocus={(ev) => ev.preventDefault()}>
          <DropdownMenuItem onClick={() => onPlay(e)}>
            <Play className="h-4 w-4" />
            {player !== "web" ? tm("playExternal", { player }) : halfway(e) ? tw("resume") : tm("play")}
          </DropdownMenuItem>
          {halfway(e) && (
            <DropdownMenuItem onClick={() => onPlay(e, undefined, 0)}>
              <RotateCcw className="h-4 w-4" />
              {td("fromStart")}
            </DropdownMenuItem>
          )}
          {other && (
            <DropdownMenuItem onClick={() => onPlay(e, other)}>
              {other === "web" ? <Globe className="h-4 w-4" /> : <MonitorPlay className="h-4 w-4" />}
              {other === "web" ? to("playInWeb") : to("playIn", { player: other })}
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => onWatched(e, !e.isPlayed)}>
            <CheckCircle className={`h-4 w-4 ${e.isPlayed ? "text-green-400" : ""}`} />
            {e.isPlayed ? tw("markUnwatched") : tw("markWatched")}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => onUpTo(e)}>
            <CheckCheck className="h-4 w-4" />
            {t("upToHere")}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => onRate(e)}>
            <Star className="h-4 w-4" />
            {tm("setRating")}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => onInfo(e)}>
            <Info className="h-4 w-4" />
            {tm("mediaInfo")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      )}
    </DropdownMenu>
  );
}
