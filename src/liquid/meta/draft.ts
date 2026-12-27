"use client";

import { useState } from "react";

// Keys starting with "_" are view-only (photo, list key) and never count as edits.
const flat = (v: unknown) => JSON.stringify(v, (k, x) => (k.startsWith("_") ? undefined : x));
const same = (a: unknown, b: unknown) => a === b || flat(a) === flat(b);

interface State<T> {
  id: string | null;
  source: T | undefined;
  base: T;
  draft: T;
}

/**
 * Form state over server data. New data for the same record (an image upload
 * refetches it) only replaces fields the user has not touched.
 */
export function useDraft<T extends object>(id: string, source: T | undefined, empty: T) {
  const [state, setState] = useState<State<T>>({ id: null, source: undefined, base: empty, draft: empty });
  if (source && (state.id !== id || state.source !== source)) {
    const next = { id, source, base: source, draft: { ...source } };
    if (state.id === id)
      for (const k of Object.keys(source) as (keyof T)[])
        if (!same(state.draft[k], state.base[k])) next.draft[k] = state.draft[k];
    setState(next);
  }
  const { base, draft } = state;
  const dirty = (Object.keys(draft) as (keyof T)[]).filter((k) => !same(draft[k], base[k]));
  return {
    /** False until this record's data has arrived. */
    ready: state.id === id,
    draft,
    base,
    dirty,
    isDirty: (...keys: (keyof T)[]) => keys.some((k) => dirty.includes(k)),
    set: (patch: Partial<T>) => setState((s) => ({ ...s, draft: { ...s.draft, ...patch } })),
    reset: (key: keyof T) => setState((s) => ({ ...s, draft: { ...s.draft, [key]: s.base[key] } })),
    /** Saved: the current values become the reference. */
    commit: (saved: T) => setState((s) => ({ ...s, base: saved })),
  };
}

export type Draft<T extends object> = ReturnType<typeof useDraft<T>>;
