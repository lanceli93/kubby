"use client";

import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { Check, ChevronDown, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { GlassSegmented } from "@/liquid/glass";
import { focusPanel, getRecord } from "./prefetch";
import "./meta.css";

interface Stream {
  streamIndex: number;
  discNumber?: number | null;
  streamType: "video" | "audio" | "subtitle";
  codec: string | null;
  profile: string | null;
  bitrate: number | null;
  language: string | null;
  title: string | null;
  isDefault: boolean;
  isForced: boolean;
  width: number | null;
  height: number | null;
  bitDepth: number | null;
  frameRate: string | null;
  hdrType: string | null;
  pixFmt: string | null;
  level: number | null;
  channels: number | null;
  channelLayout: string | null;
  sampleRate: number | null;
}

interface FileInfo {
  fileName: string;
  filePath: string;
  container: string | null;
  fileSize: number | null;
  totalBitrate: number | null;
  formatName: string | null;
}

interface Disc extends FileInfo {
  discNumber: number;
  label: string | null;
  runtimeSeconds: number | null;
  videoCodec: string | null;
  audioCodec: string | null;
  videoWidth: number | null;
  videoHeight: number | null;
  audioChannels: number | null;
}

interface MediaInfo extends FileInfo {
  durationSeconds: number | null;
  streams: Stream[];
  discs?: Disc[];
}

const CODECS: Record<string, string> = {
  h264: "H.264", hevc: "HEVC", av1: "AV1", vp9: "VP9", vp8: "VP8", mpeg4: "MPEG-4", mpeg2video: "MPEG-2", vc1: "VC-1", wmv2: "WMV",
  aac: "AAC", ac3: "Dolby Digital", eac3: "Dolby Digital+", truehd: "Dolby TrueHD", dts: "DTS", flac: "FLAC", opus: "Opus", mp3: "MP3", vorbis: "Vorbis",
  subrip: "SRT", ass: "ASS", ssa: "SSA", webvtt: "WebVTT", mov_text: "MP4 Text", hdmv_pgs_subtitle: "PGS", dvd_subtitle: "VobSub",
};
const codecName = (c: string | null) => (c ? (CODECS[c.toLowerCase()] ?? c.toUpperCase()) : "–");

// ISO 639-2/B codes that Intl does not map to a language on its own.
const BIBLIO: Record<string, string> = { chi: "zh", fre: "fr", ger: "de", dut: "nl", gre: "el", per: "fa", rum: "ro", slo: "sk", cze: "cs", may: "ms", ice: "is", mac: "mk", baq: "eu", arm: "hy", geo: "ka", alb: "sq", bur: "my", tib: "bo", wel: "cy" };
function languageName(code: string | null, locale: string): string | null {
  if (!code || /^(und|mis|zxx|mul)$/i.test(code)) return null;
  try {
    return new Intl.DisplayNames(locale, { type: "language" }).of(BIBLIO[code.toLowerCase()] ?? code) ?? code;
  } catch {
    return code;
  }
}

function resolutionName(w: number | null, h: number | null): string | null {
  if (!w || !h) return null;
  if (w >= 7000) return "8K";
  if (w >= 3200) return "4K";
  if (w >= 2400) return "1440p";
  if (w >= 1800) return "1080p";
  if (w >= 1200) return "720p";
  return `${h}p`;
}
function bytes(n: number | null): string | null {
  if (!n || n <= 0) return null;
  const units = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.min(Math.floor(Math.log(n) / Math.log(1024)), 4);
  const v = n / 1024 ** i;
  return `${v.toFixed(v >= 100 || i === 0 ? 0 : v >= 10 ? 1 : 2)} ${units[i]}`;
}
const bitrate = (n: number | null) => (!n || n <= 0 ? null : n >= 1e6 ? `${(n / 1e6).toFixed(n >= 1e7 ? 1 : 2)} Mbps` : `${Math.round(n / 1000)} kbps`);
const duration = (s: number | null) => {
  if (!s || s <= 0) return null;
  const p = (n: number) => String(Math.floor(n)).padStart(2, "0");
  return `${Math.floor(s / 3600)}:${p((s % 3600) / 60)}:${p(s % 60)}`;
};
function channelName(s: Pick<Stream, "channels" | "channelLayout">): string | null {
  const n = s.channels;
  if (s.channelLayout) return s.channelLayout.replace(/^mono$/, "Mono").replace(/^stereo$/, "Stereo").replace(/\(.*\)$/, "");
  return n === 8 ? "7.1" : n === 6 ? "5.1" : n === 2 ? "Stereo" : n === 1 ? "Mono" : n ? `${n} ch` : null;
}
const fps = (s: string | null) => {
  const n = parseFloat(s ?? "");
  return n > 0 ? `${Number(n.toFixed(3))} fps` : null;
};

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Plain http on the local network has no clipboard API.
    const a = document.createElement("textarea");
    a.value = text;
    a.style.cssText = "position:fixed;opacity:0";
    (document.querySelector("[role=dialog]") ?? document.body).appendChild(a);
    a.select();
    const ok = document.execCommand("copy");
    a.remove();
    return ok;
  }
}

function CopyButton({ text, label, children }: { text: string; label: string; children?: ReactNode }) {
  const t = useTranslations("metaEdit");
  const [done, setDone] = useState(false);
  return (
    <Button
      variant="ghost"
      size={children ? "sm" : "icon-sm"}
      title={label}
      aria-label={label}
      onClick={async () => {
        if (!(await copyText(text))) return;
        setDone(true);
        setTimeout(() => setDone(false), 1400);
      }}
    >
      {done ? <Check /> : <Copy />}
      {children && (done ? t("copied") : children)}
    </Button>
  );
}

type Rows = [label: string, value: string | null | undefined | false][];

function StreamBlock({ head, note, marks, rows }: { head: string; note?: string | null; marks?: string[]; rows: Rows }) {
  return (
    <div className="mt-stream">
      <p className="mt-stream-head">
        {head}
        {note && <span>{note}</span>}
        {marks?.map((m) => <em key={m}>{m}</em>)}
      </p>
      <dl>
        {rows.map(
          ([k, v]) =>
            v && (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ),
        )}
      </dl>
    </div>
  );
}

export function LiquidMediaInfo({ movieId, open, onOpenChange, apiBase = "/api/movies" }: {
  movieId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  apiBase?: string;
}) {
  const t = useTranslations("mediaInfoDialog");
  const te = useTranslations("metaEdit");
  const { data, isError } = useQuery<MediaInfo>({ queryKey: ["media-info", apiBase, movieId], queryFn: () => getRecord(`${apiBase}/${movieId}/media-info`), enabled: open });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent aria-describedby={undefined} className="mt-info gap-0 p-0" onOpenAutoFocus={focusPanel} onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
        <DialogTitle className="px-6 pt-5">{t("title")}</DialogTitle>
        {data ? <Info data={data} movieId={movieId} apiBase={apiBase} /> : <p className="mt-empty">{isError ? te("loadFailed") : ""}</p>}
      </DialogContent>
    </Dialog>
  );
}

function Info({ data, movieId, apiBase }: { data: MediaInfo; movieId: string; apiBase: string }) {
  const t = useTranslations("mediaInfoDialog");
  const te = useTranslations("metaEdit");
  const locale = useLocale();
  const discs = data.discs ?? [];
  const [discNo, setDiscNo] = useState(1);
  const disc = discs.find((d) => d.discNumber === discNo);
  const file: FileInfo = disc ?? data;
  const streams = discs.length ? data.streams.filter((s) => (s.discNumber ?? 1) === discNo) : data.streams;
  const of = (k: Stream["streamType"]) => streams.filter((s) => s.streamType === k);
  const [video, audio, subs] = [of("video"), of("audio"), of("subtitle")];
  const v = video[0];
  const a = audio.find((s) => s.isDefault) ?? audio[0];
  const w = v?.width ?? disc?.videoWidth ?? null;
  const h = v?.height ?? disc?.videoHeight ?? null;
  const facts: [string, string | null | undefined, string | null | undefined][] = [
    [t("resolution"), resolutionName(w, h), w && h ? `${w} × ${h}` : null],
    [t("videoTab"), v || disc?.videoCodec ? codecName(v?.codec ?? disc?.videoCodec ?? null) : null, v?.hdrType ?? fps(v?.frameRate ?? null)],
    [t("audioTab"), a || disc?.audioCodec ? codecName(a?.codec ?? disc?.audioCodec ?? null) : null, channelName(a ?? { channels: disc?.audioChannels ?? null, channelLayout: null })],
    [t("fileSize"), bytes(file.fileSize), bitrate(file.totalBitrate)],
    [t("duration"), duration(disc ? disc.runtimeSeconds : data.durationSeconds), file.container?.toUpperCase()],
  ];
  const marks = (s: Stream, many: boolean) => [...(many && s.isDefault ? [t("default")] : []), ...(s.isForced ? [t("forced")] : [])];
  const lang = (s: Stream) => languageName(s.language, locale);

  return (
    <div className="mt-info-scroll">
      {discs.length > 1 && (
        <GlassSegmented variant="quiet" size="sm" className="mx-6 mb-1 mt-3 self-start" label={te("disc")} value={String(discNo)} onChange={(x) => setDiscNo(Number(x))} items={discs.map((d) => ({ value: String(d.discNumber), label: d.label || `CD${d.discNumber}` }))} />
      )}
      <dl className="mt-info-facts">
        {facts.map(
          ([label, value, sub]) =>
            value && (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
                {sub && <dd>{sub}</dd>}
              </div>
            ),
        )}
      </dl>
      {streams.length ? (
        <div className="mt-info-cols">
          {!!video.length && (
            <section>
              <h3>{t("videoTab")}</h3>
              {video.map((s) => (
                <StreamBlock
                  key={s.streamIndex}
                  head={codecName(s.codec)}
                  note={s.profile}
                  marks={marks(s, video.length > 1)}
                  rows={[
                    [t("resolution"), s.width && s.height ? `${s.width} × ${s.height}` : null],
                    [t("frameRate"), fps(s.frameRate)],
                    [t("bitrate"), bitrate(s.bitrate)],
                    [t("bitDepth"), s.bitDepth ? `${s.bitDepth} bit` : null],
                    [t("hdr"), s.hdrType],
                    [t("pixelFormat"), s.pixFmt],
                    [t("level"), s.level && s.level > 0 ? String(s.level) : null],
                    [t("language"), lang(s)],
                    [t("title2"), s.title],
                  ]}
                />
              ))}
            </section>
          )}
          {!!audio.length && (
            <section>
              <h3>
                {t("audioTab")}
                {audio.length > 1 && <span>{audio.length}</span>}
              </h3>
              {audio.map((s) => (
                <StreamBlock
                  key={s.streamIndex}
                  head={lang(s) ?? codecName(s.codec)}
                  note={lang(s) ? codecName(s.codec) : s.profile}
                  marks={marks(s, audio.length > 1)}
                  rows={[
                    [t("channels"), channelName(s)],
                    [t("bitrate"), bitrate(s.bitrate)],
                    [t("sampleRate"), s.sampleRate ? `${Number((s.sampleRate / 1000).toFixed(1))} kHz` : null],
                    [t("profile"), lang(s) ? s.profile : null],
                    [t("title2"), s.title],
                  ]}
                />
              ))}
            </section>
          )}
          {!!subs.length && (
            <section>
              <h3>
                {t("subtitlesTab")}
                {subs.length > 1 && <span>{subs.length}</span>}
              </h3>
              {subs.map((s) => (
                <StreamBlock key={s.streamIndex} head={lang(s) ?? s.title ?? codecName(s.codec)} note={lang(s) || s.title ? codecName(s.codec) : null} marks={marks(s, true)} rows={[[t("title2"), lang(s) ? s.title : null]]} />
              ))}
            </section>
          )}
        </div>
      ) : (
        <p className="mt-empty">
          {t("noStreams")}
          <small>{t("rescanHint")}</small>
        </p>
      )}
      <div className="mt-info-file">
        <span title={file.filePath}>{file.filePath}</span>
        <CopyButton text={file.filePath} label={te("copyPath")} />
      </div>
      <Raw url={`${apiBase}/${movieId}/media-info/raw?disc=${discNo}`} fallback={data} />
    </div>
  );
}

/** ffprobe's own output, fetched when asked for. */
function Raw({ url, fallback }: { url: string; fallback: MediaInfo }) {
  const te = useTranslations("metaEdit");
  const [open, setOpen] = useState(false);
  const { data, isError } = useQuery<unknown>({ queryKey: ["media-info-raw", url], queryFn: () => getRecord(url), enabled: open, retry: false, staleTime: Infinity });
  const text = data || isError ? JSON.stringify(data ?? fallback, null, 2) : "";
  return (
    <div className="mt-raw" data-open={open || undefined}>
      <div>
        <button type="button" className="focus-ring" aria-expanded={open} onClick={() => setOpen(!open)}>
          <ChevronDown />
          {te("raw")}
        </button>
        {open && text && (
          <CopyButton text={text} label={te("copy")}>
            {te("copy")}
          </CopyButton>
        )}
      </div>
      {open && <pre tabIndex={0}>{text || te("reading")}</pre>}
    </div>
  );
}
