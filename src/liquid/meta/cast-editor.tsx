"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { GripVertical, Plus, Search, X } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { resolveImageSrc } from "@/lib/image-utils";
import { KINDS } from "../domains";
import type { PersonKind } from "../wall/items";

export const CAST_TYPES = ["actor", "director", "writer", "producer"] as const;
export type CastType = (typeof CAST_TYPES)[number];

export interface CastRow {
  _key: string;
  name: string;
  type: CastType;
  role: string;
  _photo?: string | null;
}

interface FoundPerson {
  id: string;
  name: string;
  type: string;
  photoPath?: string | null;
  movieCount?: number;
  showCount?: number;
}

let serial = 0;
export const castKey = () => `c${++serial}`;
const asType = (t: string): CastType => (CAST_TYPES as readonly string[]).includes(t) ? (t as CastType) : "actor";

export function Face({ name, photo }: { name: string; photo?: string | null }) {
  const [bad, setBad] = useState<string | null>(null);
  return (
    <span className="mt-face" aria-hidden>
      {photo && bad !== photo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={resolveImageSrc(photo, 96)} alt="" loading="lazy" draggable={false} onError={() => setBad(photo)} />
      ) : (
        name.trim().charAt(0).toUpperCase()
      )}
    </span>
  );
}

/** Search box that adds people already in the library, or a new name. */
function AddPerson({ rows, people, onAdd }: { rows: CastRow[]; people: PersonKind; onAdd: (p: { name: string; type: CastType; photo?: string | null }) => void }) {
  const t = useTranslations("metaEdit");
  const tm = useTranslations("metadata");
  const tv = useTranslations("tvWall");
  const [text, setText] = useState("");
  const [query, setQuery] = useState("");
  const [focused, setFocused] = useState(false);
  const [at, setAt] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const h = setTimeout(() => setQuery(text.trim()), 140);
    return () => clearTimeout(h);
  }, [text]);
  const { data, isPlaceholderData } = useQuery<{ items: FoundPerson[] }>({
    queryKey: [KINDS[people].list, "cast-search", query],
    queryFn: () => fetch(`${KINDS[people].api}?search=${encodeURIComponent(query)}&sort=${people === "person" ? "movieCount" : "showCount"}&offset=0`).then((r) => r.json()),
    enabled: query.length > 0,
    placeholderData: (old) => old,
  });
  const name = text.trim();
  const low = name.toLowerCase();
  const found = name ? (data?.items ?? []).filter((p) => p.name.toLowerCase().includes(low)).slice(0, 7) : [];
  const exact = found.some((p) => p.name.toLowerCase() === low);
  const settled = query === name && !!data && !isPlaceholderData;
  const canCreate = !!name && !exact && settled;
  const count = found.length + (canCreate ? 1 : 0);
  const cursor = Math.min(at, Math.max(count - 1, 0));
  const open = focused && count > 0;
  const has = (p: FoundPerson) => rows.some((r) => r.name === p.name && r.type === asType(p.type));

  const pick = (i: number) => {
    const p = found[i];
    if (p) onAdd({ name: p.name, type: asType(p.type), photo: p.photoPath });
    else if (canCreate) onAdd({ name, type: "actor" });
    else return;
    setText("");
    setAt(0);
  };
  const key = (e: KeyboardEvent) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Enter" && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      if (open) pick(cursor);
    } else if (open && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      e.preventDefault();
      setAt((cursor + (e.key === "ArrowDown" ? 1 : -1) + count) % count);
    } else if (e.key === "Escape" && text) setText("");
  };

  return (
    <div className="mt-add">
      <label>
        <Search />
        <input
          ref={input}
          value={text}
          role="combobox"
          aria-expanded={focused && !!text}
          aria-controls="mt-people"
          aria-label={tm("addCast")}
          placeholder={t("addPerson")}
          autoComplete="off"
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onChange={(e) => {
            setText(e.target.value);
            setAt(0);
          }}
          onKeyDown={key}
        />
      </label>
      {open && (
        <div id="mt-people" role="listbox" className="mt-suggest w-full" onMouseDown={(e) => e.preventDefault()}>
          {found.map((p, i) => (
            <button key={p.id} type="button" role="option" aria-selected={i === cursor} tabIndex={-1} onMouseMove={() => setAt(i)} onClick={() => pick(i)}>
              <Face name={p.name} photo={p.photoPath} />
              <span className="truncate">{p.name}</span>
              <small>
                {has(p) ? t("alreadyIn") : tm(asType(p.type))}
                {!has(p) && !!p.movieCount && ` · ${t("films", { count: p.movieCount })}`}
                {!has(p) && !!p.showCount && ` · ${tv("films", { count: p.showCount })}`}
              </small>
            </button>
          ))}
          {canCreate && (
            <button type="button" role="option" aria-selected={cursor === found.length} tabIndex={-1} onMouseMove={() => setAt(found.length)} onClick={() => pick(found.length)}>
              <span className="mt-face" aria-hidden>
                <Plus />
              </span>
              <span className="truncate">{t("createPerson", { name })}</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}

interface Drag {
  from: number;
  to: number;
  dy: number;
  row: number;
  settling?: boolean;
}

export function CastEditor({ rows, onChange, people = "person", scroller }: {
  rows: CastRow[];
  onChange: (rows: CastRow[]) => void;
  /** Whose people are offered: films and TV keep their own. */
  people?: PersonKind;
  /** Scrolls while a row is dragged near its edges. */
  scroller?: RefObject<HTMLElement | null>;
}) {
  const t = useTranslations("metaEdit");
  const tm = useTranslations("metadata");
  const list = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const focusNext = useRef<string | null>(null);
  const patch = (i: number, p: Partial<CastRow>) => onChange(rows.map((r, k) => (k === i ? { ...r, ...p } : r)));
  const shift = (from: number, to: number) => {
    if (to < 0 || to >= rows.length || to === from) return;
    const next = [...rows];
    next.splice(to, 0, ...next.splice(from, 1));
    onChange(next);
  };

  // A new row: bring it into view, ready to type the part.
  useEffect(() => {
    const k = focusNext.current;
    if (!k) return;
    focusNext.current = null;
    const el = list.current?.querySelector<HTMLInputElement>(`[data-key="${k}"] .mt-cast-role`);
    el?.scrollIntoView({ block: "center" });
    el?.focus();
  }, [rows]);

  const grab = (e: ReactPointerEvent<HTMLButtonElement>, from: number) => {
    if (e.button !== 0 || drag) return;
    const el = e.currentTarget.closest<HTMLElement>("[data-key]");
    if (!el) return;
    e.preventDefault();
    e.currentTarget.focus({ preventScroll: true });
    const pane = scroller?.current ?? el.closest<HTMLElement>(".mt-body");
    const row = el.offsetHeight + parseFloat(getComputedStyle(list.current!).rowGap || "0");
    const y0 = e.clientY;
    const s0 = pane?.scrollTop ?? 0;
    let y = y0;
    let now: Drag = { from, to: from, dy: 0, row };
    let raf = 0;
    setDrag(now);
    const place = () => {
      const dy = Math.min(Math.max(y - y0 + (pane?.scrollTop ?? 0) - s0, -from * row), (rows.length - 1 - from) * row);
      now = { ...now, dy, to: from + Math.round(dy / row) };
      setDrag(now);
    };
    const tick = () => {
      if (pane) {
        const b = pane.getBoundingClientRect();
        const edge = row * 0.9;
        const push = y < b.top + edge ? y - b.top - edge : y > b.bottom - edge ? y - b.bottom + edge : 0;
        if (push) {
          pane.scrollTop += Math.max(-1, Math.min(1, push / edge)) * row * 0.22;
          place();
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    const move = (m: PointerEvent) => {
      y = m.clientY;
      place();
    };
    const end = (m: PointerEvent) => {
      cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      const to = m.type === "pointercancel" ? from : now.to;
      setDrag({ ...now, to, dy: (to - from) * row, settling: true });
      setTimeout(() => {
        setDrag(null);
        shift(from, to);
      }, 110);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  };

  const offset = (i: number) => {
    if (!drag) return undefined;
    if (i === drag.from) return `translateY(${drag.dy}px)`;
    if (i > drag.from && i <= drag.to) return `translateY(${-drag.row}px)`;
    if (i < drag.from && i >= drag.to) return `translateY(${drag.row}px)`;
    return undefined;
  };

  return (
    <div className="mt-cast">
      <AddPerson
        rows={rows}
        people={people}
        onAdd={(p) => {
          const _key = castKey();
          focusNext.current = _key;
          onChange([...rows, { _key, name: p.name, type: p.type, role: "", _photo: p.photo }]);
        }}
      />
      {rows.length === 0 && <p className="mt-empty">{t("noCast")}</p>}
      <div ref={list} className="mt-cast-list" data-dragging={drag ? "" : undefined} role="list">
        {rows.map((r, i) => (
          <div key={r._key} role="listitem" data-key={r._key} className="mt-cast-row" data-held={drag?.from === i || undefined} data-settling={(drag?.from === i && drag.settling) || undefined} style={{ transform: offset(i) }}>
            <button
              type="button"
              className="mt-grip focus-ring"
              aria-label={t("reorder", { name: r.name })}
              title={t("dragHint")}
              onPointerDown={(e) => grab(e, i)}
              onKeyDown={(e) => {
                if (e.altKey || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
                e.preventDefault();
                shift(i, i + (e.key === "ArrowUp" ? -1 : 1));
              }}
            >
              <GripVertical />
            </button>
            <Face name={r.name} photo={r._photo} />
            <input className="mt-cast-name" value={r.name} aria-label={tm("name")} placeholder={tm("name")} onChange={(e) => patch(i, { name: e.target.value, _photo: null })} />
            <Select value={r.type} onValueChange={(v: CastType) => patch(i, { type: v })}>
              <SelectTrigger size="sm" className="mt-cast-type" aria-label={tm("type")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent position="popper" align="start">
                {CAST_TYPES.map((v) => (
                  <SelectItem key={v} value={v}>
                    {tm(v)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <input className="mt-cast-role" value={r.role} aria-label={tm("role")} placeholder={r.type === "actor" ? tm("role") : ""} onChange={(e) => patch(i, { role: e.target.value })} />
            <button type="button" className="mt-cast-x focus-ring" aria-label={`${t("remove")} ${r.name}`} title={t("remove")} onClick={() => onChange(rows.filter((_, k) => k !== i))}>
              <X />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
