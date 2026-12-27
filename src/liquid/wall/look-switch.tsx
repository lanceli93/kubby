"use client";

import { useSyncExternalStore } from "react";

// TEMPORARY: lets the wall's arrangements be compared on the real page. Goes
// away once one is chosen.

const LOOKS = [
  { name: "只有海报", feature: false, captions: false },
  { name: "大剧照", feature: true, captions: false },
  { name: "片名评分", feature: false, captions: true },
  { name: "两者都要", feature: true, captions: true },
];
const KEY = "kubby-look";
const subs = new Set<() => void>();
const read = () => {
  const n = Number(localStorage.getItem(KEY) ?? 3);
  return n >= 0 && n < LOOKS.length ? n : 3;
};
const subscribe = (cb: () => void) => {
  subs.add(cb);
  return () => void subs.delete(cb);
};
const useIndex = () => useSyncExternalStore(subscribe, read, () => 3);

export const useLook = () => LOOKS[useIndex()];

export function LookSwitch() {
  const at = useIndex();
  return (
    <div role="group" aria-label="排法" className="fixed bottom-24 left-1/2 z-20 flex -translate-x-1/2 whitespace-nowrap md:bottom-5 gap-1 rounded-full bg-[rgba(24,24,32,.92)] p-1 text-[0.88rem] shadow-[0_6px_24px_rgba(0,0,0,.5)]">
      {LOOKS.map((l, i) => (
        <button
          key={l.name} type="button" aria-pressed={i === at}
          className={`focus-ring h-9 cursor-pointer rounded-full px-3 md:px-4 ${i === at ? "bg-white/20 text-white" : "text-white/75 hover:text-white"}`}
          onClick={() => {
            localStorage.setItem(KEY, String(i));
            subs.forEach((f) => f());
          }}
        >
          {l.name}
        </button>
      ))}
    </div>
  );
}
