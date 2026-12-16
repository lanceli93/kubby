/** Public subtitle track shape — the API contract in docs/tasks-subtitles.md. */
export interface SubtitleTrack {
  id: string; // "ext-<12-hex sha1 of file name>" | "emb-<streamIndex>"
  source: "external" | "embedded";
  label: string;
  language: string | null;
  format: string; // "srt" | "ass" | "ssa" | "vtt" | codec name for embedded
  isDefault: boolean;
  isForced: boolean;
  supported: boolean; // false for image-based (PGS / VobSub / DVB)
}

/** Server-side track: public fields plus where to read it from. Never sent to clients. */
export type ResolvedSubtitleTrack =
  | (SubtitleTrack & { source: "external"; filePath: string })
  | (SubtitleTrack & { source: "embedded"; streamIndex: number });

export function toPublicTrack(t: ResolvedSubtitleTrack): SubtitleTrack {
  return {
    id: t.id,
    source: t.source,
    label: t.label,
    language: t.language,
    format: t.format,
    isDefault: t.isDefault,
    isForced: t.isForced,
    supported: t.supported,
  };
}
