"use client";

import { useState } from "react";
import Link from "next/link";
import { Check, ChevronDown, Globe, Play as PlayIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import type { Player } from "@/lib/external-player";
import { GlassButton, GlassPopover, type GlassLayer } from "@/liquid/glass";
import { cn } from "@/lib/utils";
import type { PlayerChoice } from "./use-player";
import styles from "./player.module.css";

interface Props {
  choice: PlayerChoice;
  /** Plays now in that player and leaves the default alone. */
  onOnce: (player: Player) => void;
  /** The choice could not be saved. */
  onFailed: () => void;
  layer?: GlassLayer;
  group?: string;
  /** The button has left the screen: no panel either. */
  away?: boolean;
  /** Only there while a desktop player is on (phones). */
  onlyWhenOn?: boolean;
  align?: "start" | "center";
  /** On the panel, to line it up with what the button belongs to. */
  panelClassName?: string;
  sideOffset?: number;
  className?: string;
}

/** The player's name next to the play button, and the panel where it is changed. */
export function PlayerPicker({ choice, onOnce, onFailed, layer, group, away, onlyWhenOn, align = "start", sideOffset = 12, className, panelClassName }: Props) {
  const t = useTranslations("openWith");
  const [open, setOpen] = useState(false);
  const shown = open && !away;
  // nothing to choose from, or not known yet which one it is: no name
  if (!choice.prefs || choice.players.length < 2 || (onlyWhenOn && choice.current === "web" && !shown)) return null;
  const name = choice.current === "web" ? t("web") : choice.current;
  return (
    <GlassPopover
      open={shown} onOpenChange={setOpen} side="top" align={align} sideOffset={sideOffset} label={t("title")} className={cn(styles.panel, panelClassName)}
      trigger={
        <GlassButton size="sm" layer={layer} group={group} label={t("current", { player: name })} className={cn(styles.name, className)} data-player={choice.current}>
          {name}
          <ChevronDown aria-hidden />
        </GlassButton>
      }
    >
      <Players
        choice={choice} onFailed={onFailed}
        onOnce={(p) => {
          setOpen(false);
          onOnce(p);
        }}
      />
    </GlassPopover>
  );
}

/** The list itself, for any panel. */
export function Players({ choice, onOnce, onFailed }: Pick<Props, "choice" | "onOnce" | "onFailed">) {
  const t = useTranslations("openWith");
  const { players, current } = choice;
  return (
    <ul className={styles.list} aria-label={t("title")}>
      {players.map((p) => {
        const on = p === current;
        const name = p === "web" ? t("web") : p;
        const once = p === "web" ? t("onceInWeb") : t("onceIn", { player: p });
        return (
          <li key={p} data-on={on || undefined}>
            <div className={styles.row}>
              <button type="button" className={cn(styles.pick, "focus-ring")} aria-pressed={on} onClick={() => !on && choice.choose(p).catch(onFailed)}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {p === "web" ? <Globe aria-hidden /> : <img src={`/icons/${p.toLowerCase()}.png`} alt="" />}
                <span>
                  <b>{name}</b>
                  <small>{p === "web" ? t("webNote") : t("desktopNote")}</small>
                </span>
                {on && <Check aria-hidden className={styles.check} />}
              </button>
              {!on && (
                <button type="button" className={cn(styles.once, "focus-ring")} title={once} aria-label={once} onClick={() => onOnce(p)}>
                  <PlayIcon aria-hidden />
                  {t("once")}
                </button>
              )}
            </div>
            {on && p !== "web" && <How choice={choice} name={name} onFailed={onFailed} />}
          </li>
        );
      })}
    </ul>
  );
}

/** What the desktop player is given: the file, or a stream. Away from the server only the stream works. */
function How({ choice: { file, mode, openAs }, name, onFailed }: Pick<Props, "choice" | "onFailed"> & { name: string }) {
  const t = useTranslations("openWith");
  if (!file) return <p className={styles.only}>{t("streamOnly")}</p>;
  return (
    <div className={styles.how} role="group" aria-label={t("how", { player: name })}>
      {(["local", "stream"] as const).map((m) => (
        <button key={m} type="button" className="focus-ring" aria-pressed={m === mode} onClick={() => m !== mode && openAs(m).catch(onFailed)}>
          <i aria-hidden />
          <b>{t(m)}</b>
          <small>{t(`${m}Note`)}</small>
        </button>
      ))}
      {mode === "local" && <Link href="/preferences/playback" className="focus-ring">{t("path")}</Link>}
    </div>
  );
}
