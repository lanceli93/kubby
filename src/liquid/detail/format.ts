/** 1:02:03, always with hours so columns line up. */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const two = (n: number) => String(n).padStart(2, "0");
  return `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`;
}

/** "YYYY-MM-DD…" in the interface language, without a time zone shift. */
export function longDate(value: string | null | undefined, locale: string, month: "long" | "short" = "long"): string | null {
  const m = value && /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!m) return value || null;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return isNaN(d.getTime()) ? value : d.toLocaleDateString(locale, { year: "numeric", month, day: "numeric", timeZone: "UTC" });
}

export function fileSize(bytes: number | null | undefined): string | null {
  if (!bytes || bytes <= 0) return null;
  const gb = bytes / 1024 ** 3;
  if (gb >= 1) return `${gb.toFixed(gb >= 100 ? 0 : 1)} GB`;
  const mb = bytes / 1024 ** 2;
  return mb >= 1 ? `${mb.toFixed(0)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

const CODECS: Record<string, string> = {
  h264: "H.264", avc: "H.264", hevc: "HEVC", h265: "HEVC", av1: "AV1", vp9: "VP9", vp8: "VP8", mpeg4: "MPEG-4", mpeg2video: "MPEG-2", vc1: "VC-1",
  aac: "AAC", ac3: "Dolby Digital", eac3: "Dolby Digital+", truehd: "TrueHD", dts: "DTS", flac: "FLAC", opus: "Opus", mp3: "MP3", vorbis: "Vorbis", pcm_s16le: "PCM", pcm_s24le: "PCM",
};
export const codecName = (c: string | null | undefined) => (c ? (CODECS[c.toLowerCase()] ?? c.toUpperCase()) : null);

/** "5.1", or a key for the translated words. */
export function channels(n: number | null | undefined): string | "stereo" | "mono" | null {
  if (!n) return null;
  return n === 8 ? "7.1" : n === 7 ? "6.1" : n === 6 ? "5.1" : n === 2 ? "stereo" : n === 1 ? "mono" : `${n}ch`;
}
