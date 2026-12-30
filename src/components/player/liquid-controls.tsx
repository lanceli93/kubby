"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  AudioLines,
  Bookmark,
  BookmarkPlus,
  Captions,
  Check,
  Info,
  LocateFixed,
  Lock,
  Maximize,
  Minimize,
  Minus,
  Pause,
  Play,
  Plus,
  Settings2,
  SkipBack,
  SkipForward,
  Volume1,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { Switch } from "@/components/ui/switch";
import { formatSubtitleDelay } from "@/hooks/use-subtitles";
import { Glass, GlassButton, GlassSegmented } from "@/liquid/glass";
import type { AudioTrack } from "@/lib/playback/types";
import { LiquidTimeline } from "./liquid-timeline";
import { formatTime, type PlayerControlsProps } from "./player-controls";

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
const RESOLUTIONS = [
  { maxWidth: 0, labelKey: "resOriginal" },
  { maxWidth: 3840, labelKey: "res4K" },
  { maxWidth: 2560, labelKey: "res2_5K" },
  { maxWidth: 1920, labelKey: "res1080p" },
  { maxWidth: 1280, labelKey: "res720p" },
  { maxWidth: 854, labelKey: "res480p" },
] as const;
const VR_LAYOUTS = [
  { value: "mono", labelKey: "vrLayoutMono" },
  { value: "ou", labelKey: "vrLayoutOU" },
  { value: "sbs", labelKey: "vrLayoutSBS" },
] as const;

type Menu = "audio" | "subtitles" | "speed" | "volume" | "layout" | "settings";

interface LiquidPlayerControlsProps extends PlayerControlsProps {
  /** A menu is open or the timeline is being dragged: keep the controls up. */
  onPinChange: (pinned: boolean) => void;
  /** Episodes around this one: null = there is none, undefined = not a show, no buttons. */
  onPrevious?: (() => void) | null;
  onNext?: (() => void) | null;
}

/**
 * Controls of the player: one glass bar with the timeline in it.
 * Nothing here filters the video behind it (see liquid-player.css), and menus
 * render in place, not in a portal, so they work in fullscreen.
 */
export function LiquidPlayerControls(p: LiquidPlayerControlsProps) {
  const t = useTranslations("player");
  const [menu, setMenu] = useState<Menu | null>(null);
  const [dragging, setDragging] = useState(false);
  const { showControls, isLocked, onPinChange, showOsd } = p;

  if (isLocked && menu) setMenu(null);

  // The volume slider opens on hover and must not hold the controls up.
  const pinned = dragging || (menu !== null && menu !== "volume");
  useEffect(() => onPinChange(pinned), [pinned, onPinChange]);

  useEffect(() => {
    if (!pinned || dragging) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      e.preventDefault();
      setMenu(null);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [pinned, dragging]);

  const beads = useMemo(
    () => (isLocked ? [] : (p.bookmarks ?? []).filter((b) => (b.discNumber || 1) === p.currentDisc)),
    [isLocked, p.bookmarks, p.currentDisc],
  );
  const toggle = (m: Menu) => setMenu((v) => (v === m ? null : m));
  const skip = (dir: 1 | -1) => {
    p.onSkip(dir * p.skipSeconds);
    showOsd(`${dir > 0 ? "+" : "−"}${p.skipSeconds}s`);
  };
  const subtitles = p.subtitleTracks?.length && p.onSubtitleChange ? p.subtitleTracks : null;
  const VolumeIcon = p.isMuted || p.volume === 0 ? VolumeX : p.volume < 0.5 ? Volume1 : Volume2;

  return (
    <>
      <div className="pl-lock pl-fade" data-hidden={!showControls || undefined} onClick={(e) => e.stopPropagation()}>
        <GlassButton icon={<Lock />} label={isLocked ? t("unlock") : t("lock")} active={isLocked} onClick={p.onToggleLock} />
      </div>

      {pinned && !dragging && (
        <div
          className="absolute inset-0 z-20"
          onClick={(e) => {
            e.stopPropagation();
            setMenu(null);
          }}
        />
      )}

      <Glass
        shape="panel"
        className="pl-bar pl-fade"
        data-hidden={!showControls || undefined}
        data-locked={isLocked || undefined}
        onClick={(e: React.MouseEvent) => e.stopPropagation()}
        // Keep focus on the page, so Space and the arrows stay player shortcuts.
        onMouseDown={(e: React.MouseEvent) => {
          if (!(e.target instanceof HTMLInputElement)) e.preventDefault();
        }}
      >
        <div className="pl-transport">
          {p.onPrevious !== undefined && (
            <button type="button" className="pl-btn pl-wide pl-episode focus-ring" disabled={!p.onPrevious} onClick={p.onPrevious ?? undefined} aria-label={t("previousEpisode")} title={`${t("previousEpisode")} (P)`}>
              <SkipBack />
            </button>
          )}
          <button type="button" className="pl-btn focus-ring" onClick={() => skip(-1)} aria-label={t("rewind", { seconds: p.skipSeconds })} title={t("rewind", { seconds: p.skipSeconds })}>
            <SkipIcon seconds={p.skipSeconds} />
          </button>
          <button type="button" className="pl-play focus-ring" onClick={p.onTogglePlay} aria-label={p.isPlaying ? t("pause") : t("play")} title={`${p.isPlaying ? t("pause") : t("play")} (Space)`}>
            {p.isPlaying ? <Pause /> : <Play />}
          </button>
          <button type="button" className="pl-btn focus-ring" onClick={() => skip(1)} aria-label={t("forward", { seconds: p.skipSeconds })} title={t("forward", { seconds: p.skipSeconds })}>
            <SkipIcon seconds={p.skipSeconds} forward />
          </button>
          {p.onNext !== undefined && (
            <button type="button" className="pl-btn pl-episode focus-ring" disabled={!p.onNext} onClick={p.onNext ?? undefined} aria-label={t("nextEpisode")} title={`${t("nextEpisode")} (N)`}>
              <SkipForward />
            </button>
          )}
        </div>

        <div className="pl-line">
          <span className="pl-clock">{formatTime(p.currentTime)}</span>
          <LiquidTimeline
            currentTime={p.currentTime}
            duration={p.duration}
            bookmarks={beads}
            icons={p.customIcons}
            subtle={p.subtleMarkers}
            onSeek={p.onSeek}
            onPrepareSeek={p.onPrepareSeek}
            onRestoreView={p.onRestoreView}
            onDragChange={setDragging}
            buffered={p.buffered}
            previewUrl={p.previewUrl}
          />
          <span className="pl-clock">{formatTime(p.duration)}</span>
        </div>

        {!isLocked && (
          <div className="pl-tools">
            <button type="button" className="pl-btn focus-ring" onClick={p.onQuickBookmark} aria-label={t("quickBookmark")} title={`${t("quickBookmark")} (B)`}>
              <Bookmark />
            </button>
            <button type="button" className="pl-btn pl-wide focus-ring" onClick={p.onDetailedBookmark} aria-label={t("detailedBookmark")} title={`${t("detailedBookmark")} (Shift+B)`}>
              <BookmarkPlus />
            </button>
            <button
              type="button"
              className="pl-btn pl-word pl-wide focus-ring"
              data-on={p.is360Mode || undefined}
              aria-pressed={p.is360Mode}
              onClick={p.onToggle360Mode}
              title={p.is360Mode ? t("mode360On") : t("mode360Off")}
            >
              {t("mode360")}
            </button>
            {p.is360Mode && (
              <>
                <MenuButton
                  className="pl-word pl-wide"
                  label={t("vrLayoutLabel")}
                  open={menu === "layout"}
                  onToggle={() => toggle("layout")}
                  icon={t(VR_LAYOUTS.find((o) => o.value === p.vrLayout)!.labelKey)}
                >
                  <Options
                    title={t("vrLayoutLabel")}
                    value={p.vrLayout}
                    items={VR_LAYOUTS.map((o) => ({ value: o.value, label: t(o.labelKey) }))}
                    onPick={(v) => {
                      p.onVrLayoutChange(v);
                      setMenu(null);
                    }}
                  />
                </MenuButton>
                {p.onResetView && (
                  <button type="button" className="pl-btn focus-ring" onClick={p.onResetView} aria-label={t("resetView")} title={`${t("resetView")} (R)`}>
                    <LocateFixed />
                  </button>
                )}
              </>
            )}
            {p.audioTracks.length > 1 && (
              <MenuButton label={t("audioLabel")} hint="A" open={menu === "audio"} onToggle={() => toggle("audio")} icon={<AudioLines />}>
                <Options
                  title={t("audioLabel")}
                  value={p.audioTrack?.index ?? -1}
                  items={p.audioTracks.map((a, i) => ({ value: a.index, label: audioName(a, i, t), note: `${a.codec.toUpperCase()} · ${channelName(a.channels)}` }))}
                  onPick={(index) => {
                    p.onAudioChange(p.audioTracks.find((a) => a.index === index)!);
                    setMenu(null);
                  }}
                />
              </MenuButton>
            )}
            {subtitles && (
              <MenuButton label={t("subtitlesLabel")} hint="C" open={menu === "subtitles"} on={(p.selectedSubtitleId ?? "off") !== "off"} onToggle={() => toggle("subtitles")} icon={<Captions />}>
                <SubtitleMenu {...p} tracks={subtitles} onDone={() => setMenu(null)} />
              </MenuButton>
            )}
            <MenuButton className="pl-word pl-wide" label={t("speedLabel")} open={menu === "speed"} on={p.playbackRate !== 1} onToggle={() => toggle("speed")} icon={`${p.playbackRate}×`}>
              <Options
                title={t("speedLabel")}
                value={p.playbackRate}
                items={SPEEDS.map((r) => ({ value: r, label: r === 1 ? `1× ${t("speedNormal")}` : `${r}×` }))}
                onPick={(r) => {
                  p.onSpeedChange(r);
                  setMenu(null);
                }}
              />
            </MenuButton>
            <div
              className="pl-menu-root pl-wide"
              onPointerEnter={(e) => e.pointerType === "mouse" && setMenu((v) => v ?? "volume")}
              onPointerLeave={() => setMenu((v) => (v === "volume" ? null : v))}
            >
              <button type="button" className="pl-btn focus-ring" onClick={p.onToggleMute} aria-label={p.isMuted ? t("unmute") : t("mute")} title={menu === "volume" ? undefined : `${p.isMuted ? t("unmute") : t("mute")} (M)`}>
                <VolumeIcon />
              </button>
              {menu === "volume" && (
                <div className="pl-volume-hold">
                  <Glass shape="panel" className="pl-volume">
                    <Range vertical label={t("volume")} min={0} max={1} step={0.05} value={p.isMuted ? 0 : p.volume} onChange={p.onVolumeChange} />
                  </Glass>
                </div>
              )}
            </div>
            <MenuButton label={t("settings")} open={menu === "settings"} onToggle={() => toggle("settings")} icon={<Settings2 />}>
              <SettingsMenu {...p} onDone={() => setMenu(null)} />
            </MenuButton>
            {!p.isIOS && (
              <button type="button" className="pl-btn focus-ring" onClick={p.onToggleFullscreen} aria-label={p.isFullscreen ? t("exitFullscreen") : t("fullscreen")} title={`${p.isFullscreen ? t("exitFullscreen") : t("fullscreen")} (F)`}>
                {p.isFullscreen ? <Minimize /> : <Maximize />}
              </button>
            )}
          </div>
        )}
      </Glass>
    </>
  );
}

export const channelName = (n: number) => ({ 1: "1.0", 2: "2.0", 6: "5.1", 7: "6.1", 8: "7.1" })[n] ?? `${n}ch`;

export function audioName(a: AudioTrack, i: number, t: (key: "audioTrack", values: { number: number }) => string): string {
  let language = a.language && a.language !== "und" ? a.language : null;
  try {
    if (language) language = new Intl.DisplayNames([document.documentElement.lang || "en"], { type: "language" }).of(language) ?? language;
  } catch {
    // a tag that is no language
  }
  if (a.title && language && !a.title.toLowerCase().includes(language.toLowerCase())) return `${language} · ${a.title}`;
  return a.title ?? language ?? t("audioTrack", { number: i + 1 });
}

/** Round arrow with the number of seconds inside. */
function SkipIcon({ seconds, forward }: { seconds: number; forward?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <g transform={forward ? "translate(24 0) scale(-1 1)" : undefined}>
        <path d="M4.2 8.2A9 9 0 1 1 3 12.6" />
        <path d="M3.6 3.4v5h5" />
      </g>
      <text x="12" y="15.4" textAnchor="middle" fill="currentColor" stroke="none" fontSize={seconds > 9 ? 8.4 : 9} fontWeight="700">
        {seconds}
      </text>
    </svg>
  );
}

function MenuButton({ icon, label, hint, open, on, onToggle, className = "", children }: {
  icon: ReactNode;
  label: string;
  hint?: string;
  open: boolean;
  on?: boolean;
  onToggle: () => void;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={`pl-menu-root ${className.includes("pl-wide") ? "pl-wide" : ""}`}>
      <button
        type="button"
        className={`pl-btn focus-ring ${className}`}
        data-on={on || undefined}
        data-open={open || undefined}
        aria-label={label}
        aria-expanded={open}
        title={open ? undefined : hint ? `${label} (${hint})` : label}
        onClick={onToggle}
      >
        {icon}
      </button>
      {open && (
        <Glass shape="panel" className="pl-menu" role="group" aria-label={label}>
          {children}
        </Glass>
      )}
    </div>
  );
}

function Options<V extends string | number>({ title, value, items, onPick }: {
  title: string;
  value: V;
  items: { value: V; label: string; note?: string }[];
  onPick: (v: V) => void;
}) {
  return (
    <>
      <h3 className="pl-menu-title">{title}</h3>
      {items.map((o) => (
        <button key={o.value} type="button" className={`pl-row focus-ring ${o.note ? "pl-row-2" : ""}`} aria-pressed={o.value === value} onClick={() => onPick(o.value)}>
          {o.note ? (
            <span className="min-w-0">
              <span className="block max-w-[17rem] truncate">{o.label}</span>
              <span className="pl-sub">{o.note}</span>
            </span>
          ) : (
            o.label
          )}
          {o.value === value && <Check />}
        </button>
      ))}
    </>
  );
}

function Range({ label, min, max, step, value, onChange, vertical }: {
  label: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (v: number) => void;
  vertical?: boolean;
}) {
  return (
    <input
      type="range"
      className="pl-range"
      data-vertical={vertical || undefined}
      aria-label={label}
      min={min}
      max={max}
      step={step}
      value={value}
      style={{ "--p": `${((value - min) / (max - min)) * 100}%` } as React.CSSProperties}
      onChange={(e) => onChange(Number(e.target.value))}
      // Give the arrow keys back to the player once the mouse is done.
      onPointerUp={(e) => e.currentTarget.blur()}
    />
  );
}

function SubtitleMenu({ tracks, selectedSubtitleId = "off", onSubtitleChange, subtitleDelay = 0, onSubtitleDelayChange, subtitleLoading, subtitleError, onDone }: LiquidPlayerControlsProps & {
  tracks: NonNullable<PlayerControlsProps["subtitleTracks"]>;
  onDone: () => void;
}) {
  const t = useTranslations("player");
  const pick = (id: string) => {
    onSubtitleChange?.(id);
    onDone();
  };
  const step = (d: number) => onSubtitleDelayChange?.(Math.round((subtitleDelay + d) * 10) / 10);
  return (
    <>
      <h3 className="pl-menu-title">{t("subtitlesLabel")}</h3>
      <button type="button" className="pl-row focus-ring" aria-pressed={selectedSubtitleId === "off"} onClick={() => pick("off")}>
        {t("subtitlesOff")}
        {selectedSubtitleId === "off" && <Check />}
      </button>
      {tracks.map((track) => {
        const on = track.id === selectedSubtitleId;
        const note = !track.supported
          ? t("subtitleUnsupported")
          : on && subtitleLoading
            ? t("subtitleLoading")
            : on && subtitleError
              ? t("subtitleLoadFailed")
              : `${track.source === "external" ? t("subtitleExternal") : t("subtitleEmbedded")} · ${track.format.toUpperCase()}`;
        return (
          <button key={track.id} type="button" className="pl-row pl-row-2 focus-ring" disabled={!track.supported} aria-pressed={on} onClick={() => pick(track.id)}>
            <span className="min-w-0">
              <span className="block max-w-[17rem] truncate">{track.label}</span>
              <span className={`pl-sub ${on && subtitleError && !subtitleLoading ? "!text-[#ff9b9b]" : ""}`}>{note}</span>
            </span>
            {on && <Check />}
          </button>
        );
      })}
      {onSubtitleDelayChange && (
        <div className="pl-set pl-set-last">
          <span>{t("subtitleDelay")}</span>
          <span className="flex items-center gap-1">
            {subtitleDelay !== 0 && (
              <button type="button" className="pl-text focus-ring" onClick={() => onSubtitleDelayChange(0)}>
                {t("subtitleDelayReset")}
              </button>
            )}
            <button type="button" className="pl-step focus-ring" onClick={() => step(-0.5)} aria-label="-0.5s" title="-0.5s (Z)">
              <Minus />
            </button>
            <span className="min-w-[3.2rem] text-center tabular-nums">{formatSubtitleDelay(subtitleDelay)}</span>
            <button type="button" className="pl-step focus-ring" onClick={() => step(0.5)} aria-label="+0.5s" title="+0.5s (X)">
              <Plus />
            </button>
          </span>
        </div>
      )}
    </>
  );
}

export const ENCODERS: Record<string, string> = {
  h264_qsv: "Quick Sync (Intel GPU)",
  h264_amf: "AMF (AMD GPU)",
  h264_videotoolbox: "VideoToolbox (Apple GPU)",
  h264_nvenc: "NVENC (NVIDIA GPU)",
};

function SettingsMenu(p: LiquidPlayerControlsProps & { onDone: () => void }) {
  const t = useTranslations("player");
  const hardware = !!p.encoderName && p.encoderName !== "libx264";
  const mode = p.playbackMode && {
    direct: { name: t("modeDirect"), about: t("descDirect") },
    remux: { name: t("modeRemux"), about: t("descRemux") },
    transcode: { name: hardware ? t("modeHW") : t("modeSW"), about: ENCODERS[p.encoderName ?? ""] ?? t("encoderCpu") },
  }[p.playbackMode];
  const resolutions = RESOLUTIONS.filter((o) => o.maxWidth === 0 || !p.sourceVideoWidth || p.sourceVideoWidth > o.maxWidth);
  return (
    <div className="pl-settings">
      {/* phones: what the bar has no room for */}
      <div className="pl-narrow flex-col gap-4">
        <button
          type="button"
          className="pl-row focus-ring"
          onClick={() => {
            p.onDone();
            p.onDetailedBookmark();
          }}
        >
          {t("detailedBookmark")}
          <BookmarkPlus />
        </button>
        {p.onPrevious && (
          <button
            type="button"
            className="pl-row focus-ring"
            onClick={() => {
              p.onDone();
              p.onPrevious!();
            }}
          >
            {t("previousEpisode")}
            <SkipBack />
          </button>
        )}
        <Field label={t("speedLabel")}>
          <GlassSegmented
            variant="quiet"
            size="sm"
            label={t("speedLabel")}
            value={String(p.playbackRate)}
            onChange={(v) => p.onSpeedChange(Number(v))}
            items={SPEEDS.map((r) => ({ value: String(r), label: String(r) }))}
            className="flex w-full [&_.lg-seg]:flex-1 [&_.lg-seg]:px-0"
          />
        </Field>
        <label className="pl-set">
          {t("panorama")}
          <Switch checked={p.is360Mode} onCheckedChange={p.onToggle360Mode} />
        </label>
        {p.is360Mode && (
          <Field label={t("vrLayoutLabel")}>
            <GlassSegmented
              variant="quiet"
              size="sm"
              label={t("vrLayoutLabel")}
              value={p.vrLayout}
              onChange={p.onVrLayoutChange}
              items={VR_LAYOUTS.map((o) => ({ value: o.value, label: t(o.labelKey) }))}
              className="flex w-full [&_.lg-seg]:flex-1"
            />
          </Field>
        )}
      </div>
      {p.canConvert && resolutions.length > 1 && (
        <Field label={t("resolutionLabel")}>
          <div className="flex flex-wrap gap-1.5">
            {resolutions.map((o) => (
              <button
                key={o.maxWidth}
                type="button"
                className="pl-chip focus-ring"
                aria-pressed={o.maxWidth === p.selectedMaxWidth}
                onClick={() => {
                  if (o.maxWidth === p.selectedMaxWidth) return;
                  p.onResolutionChange(o.maxWidth);
                  p.showOsd(t("switchingTo", { label: t(o.labelKey) }));
                  p.onDone();
                }}
              >
                {t(o.labelKey)}
              </button>
            ))}
          </div>
        </Field>
      )}
      <Field label={t("skipDurationLabel")} value={t("skipDurationUnit", { seconds: p.skipSeconds })} hint={t("skipDurationHint")}>
        <Range label={t("skipDurationLabel")} min={1} max={60} step={1} value={p.skipSeconds} onChange={p.onSkipSecondsChange} />
      </Field>
      <label className="pl-set">
        {t("autoHide")}
        <Switch checked={p.autoHideControls} onCheckedChange={p.onToggleAutoHide} />
      </label>
      {mode && (
        <button
          type="button"
          className="pl-mode focus-ring"
          title="I"
          onClick={() => {
            p.onDone();
            p.onInfo();
          }}
        >
          <span>
            <span className="font-semibold text-[var(--lq-text-2)]">{mode.name}</span> {mode.about}
          </span>
          <Info />
        </button>
      )}
    </div>
  );
}

function Field({ label, value, hint, children }: { label: string; value?: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex justify-between">
        <span>{label}</span>
        {value && <span className="tabular-nums text-white">{value}</span>}
      </div>
      {children}
      {hint && <span className="pl-sub pl-touch">{hint}</span>}
    </div>
  );
}
