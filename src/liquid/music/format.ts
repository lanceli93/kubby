/** 3:07, or a dash when nobody knows. */
export function length(s: number | null | undefined): string {
  if (s == null || !Number.isFinite(s) || s < 0) return "–";
  const n = Math.floor(s);
  const m = Math.floor(n / 60);
  const sec = String(n % 60).padStart(2, "0");
  return m >= 60 ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}

/** Whole minutes of a list of songs. */
export const minutes = (tracks: readonly { durationSeconds?: number | null }[]) => Math.round(tracks.reduce((n, t) => n + (t.durationSeconds ?? 0), 0) / 60);
