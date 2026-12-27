"use client";

import { useState, useEffect } from "react";
import { useTranslations } from "next-intl";
import { useUserPreferences } from "@/hooks/use-user-preferences";
import { useQueryClient } from "@tanstack/react-query";
import { Monitor } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { LiquidPage, LiquidSection } from "@/liquid/shell/liquid-page";
import { ConfirmDialog, Field, ResetButton, Row, Rows, SaveRow, useSettingsToast } from "@/liquid/settings/kit";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const PLAYER_PRESETS: Record<string, { platform: "mac" | "win"; macPath?: string; winPath?: string; label: string; icon: string }> = {
  IINA: { platform: "mac", macPath: "/Applications/IINA.app", label: "macOS", icon: "/icons/iina.png" },
  PotPlayer: { platform: "win", winPath: "C:\\Program Files\\PotPlayer\\PotPlayerMini64.exe", label: "Windows", icon: "/icons/potplayer.png" },
};

export default function PlaybackPreferencesPage() {
  const t = useTranslations("settings");
  const tCommon = useTranslations("common");
  const queryClient = useQueryClient();
  const { data: prefs } = useUserPreferences();
  const [playbackSaving, setPlaybackSaving] = useState(false);
  const toast = useSettingsToast();
  const showPlaybackToast = toast.show;
  const [playerName, setPlayerName] = useState<string>("");
  const [playerPath, setPlayerPath] = useState("");
  const [playerMode, setPlayerMode] = useState<string>("local");
  const [isLocalhost, setIsLocalhost] = useState(false);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);

  useEffect(() => {
    const host = window.location.hostname;
    setIsLocalhost(host === "localhost" || host === "127.0.0.1" || host === "::1");
  }, []);

  const clientIsMac = typeof navigator !== "undefined" &&
    (navigator.platform?.toLowerCase().includes("mac") || navigator.userAgent?.toLowerCase().includes("mac"));
  const serverIsMac = prefs?.serverPlatform === "darwin";

  function getEffectivePlatform(mode: string): "mac" | "win" {
    return (mode === "local" ? serverIsMac : clientIsMac) ? "mac" : "win";
  }

  useEffect(() => {
    if (prefs) {
      const savedMode = prefs.externalPlayerMode || "local";
      const effectiveMode = !isLocalhost && savedMode === "local" ? "stream" : savedMode;
      setPlayerMode(effectiveMode);
      setPlayerPath(prefs.externalPlayerPath || "");

      const savedName = prefs.externalPlayerName || "";
      // Switched off on a film page: the web player is the one in use.
      if (!prefs.externalPlayerEnabled || (savedName && !isPlayerCompatible(savedName, effectiveMode))) {
        setPlayerName("");
      } else {
        setPlayerName(savedName);
      }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefs, isLocalhost]);

  function handlePlayerChange(name: string) {
    setPlayerName(name);
    // Left empty, the server looks in the usual places.
    setPlayerPath((name && name === prefs?.externalPlayerName && prefs.externalPlayerPath) || "");
  }

  function isPlayerCompatible(name: string, mode: string) {
    const preset = PLAYER_PRESETS[name];
    if (!preset) return false;
    return preset.platform === getEffectivePlatform(mode);
  }

  function handleModeChange(mode: string) {
    setPlayerMode(mode);
    if (playerName && !isPlayerCompatible(playerName, mode)) {
      setPlayerName("");
      setPlayerPath("");
    }
  }

  async function handlePlaybackSave() {
    setPlaybackSaving(true);
    try {
      const res = await fetch("/api/settings/personal-metadata", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          externalPlayerEnabled: !!playerName,
          // back to the web player: the desktop one and its path stay known
          ...(playerName && { externalPlayerName: playerName, externalPlayerPath: playerPath || null }),
          externalPlayerMode: playerMode,
        }),
      });
      if (res.ok) {
        showPlaybackToast(t("playbackSettingsSaved"), true);
        queryClient.invalidateQueries({ queryKey: ["userPreferences"] });
      } else {
        showPlaybackToast(t("failedToSave"), false);
      }
    } catch {
      showPlaybackToast(t("somethingWentWrong"), false);
    } finally {
      setPlaybackSaving(false);
    }
  }

  // Reset to defaults — clears the external player selection, going back to
  // the built-in web player.
  async function handleResetDefaults() {
    setResetConfirmOpen(false);
    setPlaybackSaving(true);
    try {
      const res = await fetch("/api/settings/personal-metadata", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          externalPlayerEnabled: false,
          externalPlayerName: null,
          externalPlayerPath: null,
          externalPlayerMode: "local",
        }),
      });
      if (res.ok) {
        setPlayerName("");
        setPlayerPath("");
        // Mirror the hydration effect's localhost correction so the UI
        // never shows "local" mode when it isn't actually selectable.
        setPlayerMode(isLocalhost ? "local" : "stream");
        showPlaybackToast(t("playbackSettingsSaved"), true);
        queryClient.invalidateQueries({ queryKey: ["userPreferences"] });
      } else {
        showPlaybackToast(t("failedToSave"), false);
      }
    } catch {
      showPlaybackToast(t("somethingWentWrong"), false);
    } finally {
      setPlaybackSaving(false);
    }
  }

  return (
    <LiquidPage title={t("playback")} width="text" actions={<ResetButton onClick={() => setResetConfirmOpen(true)} />}>
      <LiquidSection title={t("externalPlayer")} description={t("externalPlayerDesc")}>
        <Rows>
          <Row title={t("playerName")} stack>
            <div className="flex flex-col gap-1.5">
              <PlayerOption selected={!playerName} onClick={() => handlePlayerChange("")}>
                <Monitor className="h-5 w-5 flex-shrink-0 opacity-60" />
                <span>{t("playerNone")}</span>
              </PlayerOption>
              {Object.entries(PLAYER_PRESETS).map(([name, preset]) => (
                <PlayerOption
                  key={name}
                  selected={playerName === name}
                  disabled={!isPlayerCompatible(name, playerMode)}
                  onClick={() => handlePlayerChange(name)}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={preset.icon} alt="" className="h-5 w-5 flex-shrink-0 rounded" />
                  <span>{name}</span>
                  <span className="text-[0.8rem] text-[var(--lq-text-3)]">{preset.label}</span>
                </PlayerOption>
              ))}
            </div>
          </Row>
          {playerName && (
            <Row title={t("playerMode")} desc={playerMode === "local" ? t("playerModeLocalDesc") : t("playerModeStreamDesc")}>
              <Select value={playerMode} onValueChange={handleModeChange}>
                <SelectTrigger className="h-10 w-48">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="local" disabled={!isLocalhost}>{t("playerModeLocal")}</SelectItem>
                  <SelectItem value="stream">{t("playerModeStream")}</SelectItem>
                </SelectContent>
              </Select>
            </Row>
          )}
          {playerName && playerMode === "local" && (
            <div className="py-3.5 first:pt-0 last:pb-0">
              <Field label={t("playerPath")}>
                <Input
                  type="text"
                  value={playerPath}
                  onChange={(e) => setPlayerPath(e.target.value)}
                  className="h-10"
                  placeholder={PLAYER_PRESETS[playerName]?.macPath ?? PLAYER_PRESETS[playerName]?.winPath}
                />
              </Field>
            </div>
          )}
        </Rows>
        {playerName && (
          <div className="flex flex-col gap-1">
            <p className="text-[0.84rem] leading-snug text-amber-300/85">{t("externalPlayerWarning")}</p>
            <p className="text-[0.84rem] leading-snug text-[var(--lq-text-2)]">{t("externalPlayerToggleHint")}</p>
          </div>
        )}
      </LiquidSection>
      <SaveRow>
        <Button type="button" onClick={handlePlaybackSave} disabled={playbackSaving}>
          {tCommon("save")}
        </Button>
      </SaveRow>

      {toast.node}

      <ConfirmDialog
        open={resetConfirmOpen}
        onOpenChange={setResetConfirmOpen}
        title={t("resetDefaultsTitle")}
        desc={t("resetDefaultsDesc")}
        onConfirm={handleResetDefaults}
      />
    </LiquidPage>
  );
}

function PlayerOption({
  selected,
  disabled,
  onClick,
  children,
}: {
  selected: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      aria-pressed={selected}
      onClick={onClick}
      className={`flex h-11 w-full items-center gap-3 rounded-[0.8rem] px-3.5 text-left text-[0.93rem] transition-colors ${
        disabled
          ? "cursor-not-allowed bg-white/[0.025] text-[var(--lq-text-3)] opacity-50"
          : selected
            ? "cursor-pointer bg-white/[0.15] font-medium text-white"
            : "cursor-pointer bg-white/[0.055] text-[var(--lq-text-2)] hover:bg-white/[0.09] hover:text-foreground"
      }`}
    >
      {children}
    </button>
  );
}
