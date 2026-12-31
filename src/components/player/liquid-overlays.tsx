"use client";

import { Fragment, useEffect, useRef, useState, type RefObject } from "react";
import { ChevronLeft, CircleHelp, Play, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { BUILTIN_BOOKMARK_ICONS } from "@/lib/bookmark-icons";
import { resolveImageSrc } from "@/lib/image-utils";
import { Glass, GlassButton } from "@/liquid/glass";
import type { AudioTrack, PlaybackSource } from "@/lib/playback/types";
import { channelName, ENCODERS } from "./liquid-controls";
import type { PlayerIcon } from "./liquid-timeline";
import { formatTime } from "./player-controls";

export function LiquidPlayerTopBar({ title, disc, hidden, locked, onBack, onHelp }: {
  title: string;
  /** "Disc 1 / 2" on multi-disc films. */
  disc?: string;
  hidden: boolean;
  locked: boolean;
  onBack: () => void;
  onHelp: () => void;
}) {
  const t = useTranslations("nav");
  const tp = useTranslations("player");
  return (
    <div className="pl-top pl-fade" data-hidden={hidden || undefined} onClick={(e) => e.stopPropagation()}>
      <GlassButton icon={<ChevronLeft />} label={t("back")} onClick={onBack} />
      <div className="pl-heading">
        <h1>{title}</h1>
        {disc && <p>{disc}</p>}
      </div>
      {!locked && <GlassButton icon={<CircleHelp />} label={tp("shortcuts")} title={`${tp("shortcuts")} (?)`} onClick={onHelp} className="pl-help-btn" />}
    </div>
  );
}

/** Big play sign while paused. The whole picture is the button. */
export function LiquidCenterPlay({ show }: { show: boolean }) {
  if (!show) return null;
  return (
    <div className="pl-center" aria-hidden>
      <Glass shape="orb" className="pl-center-orb">
        <Play />
      </Glass>
    </div>
  );
}

/** The picture is on its way. */
export function LiquidWait({ show }: { show: boolean }) {
  if (!show) return null;
  return (
    <div className="pl-center" aria-hidden>
      <div className="pl-wait" />
    </div>
  );
}

/** What is being played, how, and whether the machine keeps up. */
export function LiquidInfo({ video, source, mode, encoder, audio }: {
  video: RefObject<HTMLVideoElement | null>;
  source: PlaybackSource | null;
  mode: "direct" | "remux" | "transcode" | null;
  encoder: string | null;
  audio: AudioTrack | null;
}) {
  const t = useTranslations("player");
  const [now, setNow] = useState({ size: "", ahead: 0, dropped: 0, total: 0 });
  useEffect(() => {
    const read = () => {
      const v = video.current;
      if (!v) return;
      const q = v.getVideoPlaybackQuality?.();
      let ahead = 0;
      for (let i = 0; i < v.buffered.length; i++) if (v.currentTime >= v.buffered.start(i) - 0.1 && v.currentTime <= v.buffered.end(i)) ahead = v.buffered.end(i) - v.currentTime;
      setNow({ size: `${v.videoWidth}×${v.videoHeight}`, ahead, dropped: q?.droppedVideoFrames ?? 0, total: q?.totalVideoFrames ?? 0 });
    };
    read();
    const timer = setInterval(read, 500);
    return () => clearInterval(timer);
  }, [video]);
  const v = source?.video;
  const how = mode && { direct: t("modeDirect"), remux: t("modeRemux"), transcode: `${t("modeConvert")} · ${ENCODERS[encoder ?? ""] ?? t("encoderCpu")}` }[mode];
  const rows: [string, string | undefined | null | false][] = [
    [t("info.how"), how],
    [t("info.file"), v && [source.container.toUpperCase(), v.codec.toUpperCase(), `${v.width}×${v.height}`, v.bitDepth > 8 && `${v.bitDepth} bit`, v.hdr, v.frameRate && `${+v.frameRate.toFixed(2)} fps`].filter(Boolean).join(" · ")],
    [t("info.sound"), audio && `${audio.codec.toUpperCase()} · ${channelName(audio.channels)}`],
    [t("info.shown"), now.size],
    [t("info.stored"), `${now.ahead.toFixed(0)} s`],
    [t("info.dropped"), `${now.dropped} / ${now.total}`],
  ];
  return (
    <Glass shape="panel" className="pl-info" onClick={(e: React.MouseEvent) => e.stopPropagation()}>
      <dl>
        {rows.map(([name, value]) => value && (
          <Fragment key={name}>
            <dt>{name}</dt>
            <dd>{value}</dd>
          </Fragment>
        ))}
      </dl>
    </Glass>
  );
}

export function LiquidOsd({ message }: { message: string | null }) {
  return (
    <div className="pl-center" role="status">
      {message && <Glass className="pl-osd">{message}</Glass>}
    </div>
  );
}

export function LiquidHelp({ show, subtitles, sounds, episodes, onClose }: { show: boolean; subtitles: boolean; sounds: boolean; episodes: boolean; onClose: () => void }) {
  const t = useTranslations("player");
  if (!show) return null;
  const rows: [string[], string][] = [
    [["Space", "K"], t("help.play")],
    [["←", "→"], t("help.seek5")],
    [["Shift ←", "Shift →"], t("help.seek30")],
    ...(episodes ? [[["P", "N"], t("help.episode")] satisfies [string[], string]] : []),
    [["↑", "↓"], t("help.volume")],
    [["M"], t("help.mute")],
    [["F", "Enter"], t("help.fullscreen")],
    [["0", "9"], t("help.tenths")],
    [["<", ">"], t("help.speed")],
    [[",", "."], t("help.frame")],
    ...(sounds ? [[["A"], t("help.audio")] satisfies [string[], string]] : []),
    [["B"], t("quickBookmark")],
    [["Shift B"], t("detailedBookmark")],
    ...(subtitles ? ([[["C"], t("help.subtitles")], [["Z", "X"], t("help.subtitleDelay")]] satisfies [string[], string][]) : []),
    [["R"], t("help.resetView")],
    [["I"], t("help.info")],
    [["?"], t("help.help")],
  ];
  return (
    <div
      className="pl-over"
      onClick={(e) => {
        e.stopPropagation();
        onClose();
      }}
    >
      <Glass shape="panel" role="dialog" aria-label={t("shortcuts")} className="pl-dialog pl-help" onClick={(e: React.MouseEvent) => e.stopPropagation()}>
        <div className="pl-dialog-head">
          <h2>{t("shortcuts")}</h2>
          <Button variant="ghost" size="icon-sm" aria-label={t("close")} onClick={onClose}>
            <X />
          </Button>
        </div>
        <dl>
          {rows.map(([keys, what]) => (
            <div key={keys.join()}>
              <dt>{what}</dt>
              <dd>
                {keys.map((k) => (
                  <kbd key={k}>{k}</kbd>
                ))}
              </dd>
            </div>
          ))}
        </dl>
      </Glass>
    </div>
  );
}

export interface BookmarkDraft {
  iconType: string;
  tags: string[];
  note: string;
}

/** Sits beside the bar, so the frame being saved stays in view. */
export function LiquidBookmarkPanel({ show, seconds, customIcons, disabledIconIds, saving, onSave, onClose }: {
  show: boolean;
  /** Playback position; read when the panel opens. */
  seconds: () => number;
  customIcons: PlayerIcon[];
  disabledIconIds: Set<string>;
  saving: boolean;
  onSave: (draft: BookmarkDraft) => void;
  onClose: () => void;
}) {
  if (!show) return null;
  return (
    <div
      className="absolute inset-0 z-40"
      onClick={(e) => {
        e.stopPropagation();
        onClose();
      }}
    >
      <BookmarkForm {...{ seconds, customIcons, disabledIconIds, saving, onSave, onClose }} />
    </div>
  );
}

function BookmarkForm({ seconds, customIcons, disabledIconIds, saving, onSave, onClose }: {
  seconds: () => number;
  customIcons: PlayerIcon[];
  disabledIconIds: Set<string>;
  saving: boolean;
  onSave: (draft: BookmarkDraft) => void;
  onClose: () => void;
}) {
  const t = useTranslations("player");
  const tp = useTranslations("personalMetadata");
  const tc = useTranslations("common");
  const [time] = useState(seconds);
  const [iconType, setIconType] = useState("bookmark");
  const [tags, setTags] = useState<string[]>([]);
  const [tag, setTag] = useState("");
  const [note, setNote] = useState("");
  const noteField = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (matchMedia("(hover: hover)").matches) noteField.current?.focus();
  }, []);

  const withTag = () => {
    const v = tag.trim();
    return v && !tags.includes(v) ? [...tags, v] : tags;
  };
  const addTag = () => {
    setTags(withTag());
    setTag("");
  };
  const save = () => onSave({ iconType, tags: withTag(), note: note.trim() });

  const types = [
    ...BUILTIN_BOOKMARK_ICONS.map((b) => ({
      id: b.id,
      label: tp(`builtinIcon_${b.id}`),
      icon: <b.icon style={{ color: b.hexColor }} />,
    })),
    ...customIcons.map((c) => ({
      id: c.id,
      label: c.label,
      // eslint-disable-next-line @next/next/no-img-element
      icon: <img src={resolveImageSrc(c.imagePath)} alt="" className="h-4 w-4 object-contain" />,
    })),
  ].filter((b) => !disabledIconIds.has(b.id));

  return (
    <Glass
      shape="panel"
      role="dialog"
      aria-label={t("addBookmark")}
      className="pl-dialog pl-form"
      onClick={(e: React.MouseEvent) => e.stopPropagation()}
      onKeyDown={(e: React.KeyboardEvent) => {
        if (e.nativeEvent.isComposing) return;
        if (e.key === "Escape") {
          e.stopPropagation();
          onClose();
        } else if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) save();
      }}
    >
      <div className="pl-dialog-head">
        <h2>
          {t("addBookmark")}
          <span className="ml-2.5 font-medium tabular-nums text-[var(--lq-text-2)]">{formatTime(time)}</span>
        </h2>
        <Button variant="ghost" size="icon-sm" aria-label={t("close")} onClick={onClose}>
          <X />
        </Button>
      </div>
      <div role="radiogroup" aria-label={tp("templateType")} className="pl-types">
        {types.map((b) => (
          <button key={b.id} type="button" role="radio" aria-checked={iconType === b.id} className="pl-chip focus-ring" onClick={() => setIconType(b.id)}>
            {b.icon}
            {b.label}
          </button>
        ))}
      </div>
      <Textarea ref={noteField} rows={2} value={note} placeholder={t("notePlaceholder")} aria-label={tp("templateNote")} onChange={(e) => setNote(e.target.value)} className="resize-none" />
      <div className="flex flex-col gap-2">
        {tags.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {tags.map((v) => (
              <button key={v} type="button" className="pl-chip focus-ring" aria-pressed="true" onClick={() => setTags(tags.filter((x) => x !== v))}>
                #{v}
                <X />
              </button>
            ))}
          </div>
        )}
        <Input
          value={tag}
          placeholder={t("tagPlaceholder")}
          aria-label={tp("templateTags")}
          enterKeyHint="done"
          onChange={(e) => setTag(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter" || e.nativeEvent.isComposing || e.ctrlKey || e.metaKey || !tag.trim()) return;
            e.preventDefault();
            addTag();
          }}
        />
      </div>
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>
          {tc("cancel")}
        </Button>
        <Button disabled={saving} onClick={save} title="Ctrl+Enter">
          {tc("save")}
        </Button>
      </div>
    </Glass>
  );
}
