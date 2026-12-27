// Arrow keys over anything marked [data-hit], by position on screen, so mixed
// grids and columns need no index bookkeeping.

type Dir = "ArrowUp" | "ArrowDown" | "ArrowLeft" | "ArrowRight";

export const isArrow = (key: string): key is Dir => /^Arrow(Up|Down|Left|Right)$/.test(key);

export function hitsIn(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>("[data-hit]")].filter((el) => el.offsetParent !== null);
}

export function focusHit(el: HTMLElement) {
  el.focus({ preventScroll: true });
  el.scrollIntoView({ block: "nearest" }); // scroll-margin keeps it clear of the bars
}

/** The nearest hit in that direction, or null at the edge. */
export function neighbour(root: HTMLElement, from: HTMLElement, dir: Dir): HTMLElement | null {
  const a = from.getBoundingClientRect();
  const horizontal = dir === "ArrowLeft" || dir === "ArrowRight";
  const sign = dir === "ArrowLeft" || dir === "ArrowUp" ? -1 : 1;
  let best: HTMLElement | null = null;
  let bestScore = Infinity;
  for (const el of hitsIn(root)) {
    if (el === from) continue;
    const b = el.getBoundingClientRect();
    let score: number;
    if (horizontal) {
      const ahead = sign > 0 ? b.left - a.right : a.left - b.right;
      if (ahead < -4) continue;
      const overlap = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      if (overlap < Math.min(a.height, b.height) * 0.3) continue;
      score = ahead + Math.abs(b.top - a.top) * 0.3;
    } else {
      const ahead = sign > 0 ? b.top - a.bottom : a.top - b.bottom;
      if (ahead < -4) continue;
      const aside = Math.max(0, b.left - a.right, a.left - b.right);
      score = ahead + aside * 3 + Math.abs(b.left - a.left) * 0.2;
    }
    if (score < bestScore) {
      bestScore = score;
      best = el;
    }
  }
  return best;
}
