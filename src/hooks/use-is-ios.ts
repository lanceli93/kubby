import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

/**
 * True on iPhone/iPad/iPod. Reads the UA after hydration (server snapshot is
 * `false`) so UI gated on it — e.g. the fullscreen button iOS can't use —
 * doesn't cause a hydration mismatch.
 */
export function useIsIOS(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => /iPad|iPhone|iPod/.test(navigator.userAgent),
    () => false,
  );
}
