import { useSyncExternalStore } from "react";

// Searches that led somewhere (a result was opened, or Enter was pressed).

const KEY = "kubby-recent-searches";
const MAX = 8;
const NONE: string[] = [];
const listeners = new Set<() => void>();
let cache: string[] | null = null;

function read(): string[] {
  if (cache) return cache;
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    cache = Array.isArray(v) ? v.filter((s): s is string => typeof s === "string").slice(0, MAX) : NONE;
  } catch {
    cache = NONE;
  }
  return cache;
}

function write(next: string[]) {
  cache = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // private mode: keep it for this visit
  }
  listeners.forEach((l) => l());
}

export function rememberSearch(q: string) {
  const text = q.trim();
  if (!text || read()[0] === text) return;
  write([text, ...read().filter((s) => s.toLowerCase() !== text.toLowerCase())].slice(0, MAX));
}

export const clearRecentSearches = () => write(NONE);

export function useRecentSearches(): string[] {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    read,
    () => NONE,
  );
}
