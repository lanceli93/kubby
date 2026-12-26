// Contract between DOM controls and the WebGL stage.
// A control that wants to be real glass registers its element here. While the
// stage is running (html[data-stage="on"]) the engine measures every entry and
// draws the glass body underneath it; the CSS glass is switched off for those
// elements. With no stage (DOM pages, no WebGL2) the CSS glass is what you see.

export type GlassShape = "pill" | "orb" | "panel" | "track";

export interface GlassEntry {
  el: HTMLElement;
  shape: GlassShape;
  /** Entries sharing a group melt into each other when close (the play orbs). */
  group?: string;
  /** Selected segment inside a pill, drawn as a raised milk-glass thumb. */
  thumb?: () => HTMLElement | null;
  /** A panel grows out of this element (the button that opened it). */
  from?: () => HTMLElement | null;
}

const entries = new Set<GlassEntry>();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((f) => f());

export function registerGlass(entry: GlassEntry): () => void {
  entries.add(entry);
  emit();
  return () => {
    entries.delete(entry);
    emit();
  };
}

export const glassEntries = (): ReadonlySet<GlassEntry> => entries;

/** Call after moving, resizing or re-selecting something inside an entry. */
export const glassMoved = emit;

export function onGlassChange(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}
