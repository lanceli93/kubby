import { useSyncExternalStore } from "react";

// Is the full view open? Opening adds a step to the history, so "back" closes
// it. Nobody else may see that step go: the address stays the same, and the
// stage counts every popstate as a page (its way back would be off by one).

const MARK = "kubbyNowPlaying";
let open = false;
let entry = false; // our step is on top of the history
let backs = 0; // back() calls whose popstate is still to come
let href = "";
const listeners = new Set<() => void>();

function set(next: boolean) {
  if (open === next) return;
  open = next;
  listeners.forEach((f) => f());
}

function push() {
  href = location.href;
  entry = true;
  history.pushState({ [MARK]: true }, "");
}

export function openFull() {
  if (open) return;
  set(true);
  if (!backs) push(); // else as soon as the last one is off the history
}

export function closeFull() {
  if (!open) return;
  set(false);
  if (!entry) return;
  entry = false;
  backs++;
  history.back();
}

/** The page below has changed: nothing to go back to. */
export function dropFull() {
  entry = false;
  set(false);
}

// Registered while the module loads, so it comes before everyone else's.
if (typeof window !== "undefined")
  window.addEventListener("popstate", (e) => {
    const ours = location.href === href;
    if (backs) {
      backs--;
      if (ours) e.stopImmediatePropagation();
      if (open && !entry && !backs) push();
    } else if (entry) {
      entry = false;
      if (ours) e.stopImmediatePropagation();
      set(false);
    }
  });

const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => {
    listeners.delete(f);
  };
};
export const useFullOpen = () => useSyncExternalStore(subscribe, () => open, () => false);

const PHONE = "(max-width: 767px)";
const onPhone = (f: () => void) => {
  const m = matchMedia(PHONE);
  m.addEventListener("change", f);
  return () => m.removeEventListener("change", f);
};
export const usePhone = () => useSyncExternalStore(onPhone, () => matchMedia(PHONE).matches, () => false);
