import type { BookEngine, CoverHandle } from "./engine";
import type { BookImage, BookLabels, BookPerson } from "./types";

/**
 * A closed cover on the page and the full-screen book are the same object: one
 * engine per person, shared, created when first needed and thrown away (GL
 * context included) shortly after nobody holds it.
 */
interface Entry {
  engine: BookEngine;
  holds: number;
  timer: ReturnType<typeof setTimeout> | null;
}

const engines = new Map<string, Entry>();
const covers = new Map<string, CoverHandle>();
const GRACE = 1500;

export const keyOf = (person: BookPerson, images: BookImage[]) =>
  [person.id, person.name, person.altName ?? "", images.length, images[0]?.path ?? "", images[images.length - 1]?.path ?? ""].join("|");

let loading: Promise<typeof import("./engine")> | null = null;
export const loadEngine = () => (loading ??= import("./engine"));

export interface Hold {
  engine: BookEngine;
  release(): void;
}

/** Rejects when WebGL is missing. */
export async function acquire(person: BookPerson, images: BookImage[], labels: BookLabels): Promise<Hold> {
  const { BookEngine } = await loadEngine();
  const key = keyOf(person, images);
  let e = engines.get(key);
  if (!e) {
    e = { engine: new BookEngine(person, images, labels), holds: 0, timer: null };
    engines.set(key, e);
  }
  const entry = e;
  entry.holds++;
  if (entry.timer) clearTimeout(entry.timer);
  entry.timer = null;
  let done = false;
  return {
    engine: entry.engine,
    release() {
      if (done) return;
      done = true;
      if (--entry.holds > 0) return;
      entry.timer = setTimeout(() => {
        engines.delete(key);
        entry.engine.dispose();
      }, GRACE);
    },
  };
}

export function registerCover(id: string, handle: CoverHandle) {
  covers.set(id, handle);
  return () => {
    if (covers.get(id) === handle) covers.delete(id);
  };
}

export const coverFor = (id: string) => covers.get(id) ?? null;

export function hasWebGL2(): boolean {
  try {
    const c = document.createElement("canvas");
    const gl = c.getContext("webgl2");
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    return !!gl;
  } catch {
    return false;
  }
}
