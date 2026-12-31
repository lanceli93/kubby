"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useTranslations } from "next-intl";
import { GlassToast } from "@/components/ui/glass-toast";
import { useUserPreferences } from "@/hooks/use-user-preferences";
import { LaunchError, launchExternal, type DesktopPlayer } from "@/lib/external-player";
import styles from "./player.module.css";

interface Note {
  text: string;
  good: boolean;
  /** The web player, as the way out. */
  instead?: () => void;
}

/** Opens films in a desktop player and says what came of it. Render `notice` once. */
export function useLaunch() {
  const t = useTranslations("openWith");
  const tm = useTranslations("movies");
  const { data: prefs } = useUserPreferences();
  const [note, setNote] = useState<Note | null>(null);
  const timer = useRef(0);

  const tell = useCallback((n: Note) => {
    clearTimeout(timer.current);
    setNote(n);
    timer.current = window.setTimeout(() => setNote(null), n.instead ? 8000 : 3000);
  }, []);
  const quiet = useCallback(() => {
    clearTimeout(timer.current);
    setNote(null);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);

  /** `api`: see launchExternal. `instead` plays the same thing in the web player. */
  const launch = useCallback(
    async (player: DesktopPlayer, api: string, at: { disc?: number | null; t?: number }, instead: () => void) => {
      quiet();
      try {
        await launchExternal(player, prefs, api, at);
        tell({ text: tm("launchedIn", { player }), good: true });
      } catch (e) {
        const why = e instanceof LaunchError ? e.reason : "unknown";
        const text = why === "player-missing" ? t("missing", { player }) : why === "file-missing" ? t("fileMissing") : why === "silent" ? t("silent", { player }) : t("failed", { player });
        tell({ text, good: false, instead });
      }
    },
    [prefs, quiet, t, tell, tm],
  );

  const notice: ReactNode = note
    ? createPortal(
        <GlassToast visible success={note.good} position="top" className={styles.notice}>
          {note.text}
          {note.instead && (
            <button
              type="button" className="focus-ring"
              onClick={() => {
                quiet();
                note.instead!();
              }}
            >
              {t("useWeb")}
            </button>
          )}
        </GlassToast>,
        document.body,
      )
    : null;

  return useMemo(() => ({ launch, tell, notice }), [launch, tell, notice]);
}
