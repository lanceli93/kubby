/** Public subtitle track shape — the API contract in docs/tasks-subtitles.md. */
export interface SubtitleTrack {
  id: string; // "ext-<12-hex sha1 of file name>" | "emb-<streamIndex>"
  source: "external" | "embedded";
  label: string;
  language: string | null;
  format: string; // "srt" | "ass" | "ssa" | "vtt" | codec name for embedded
  isDefault: boolean;
  isForced: boolean;
  /** text: lines for our own overlay. ass: its own fonts, places and movement. pgs: pictures from a Blu-ray. */
  kind: "text" | "ass" | "pgs";
  supported: boolean; // false for VobSub / DVB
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
    kind: t.kind,
    supported: t.supported,
  };
}
