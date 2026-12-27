"use client";

import { useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Dialog as Radix } from "radix-ui";
import { useTranslations } from "next-intl";
import { AlertCircle, Check, ChevronLeft, ChevronRight, Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { GlassSegmented, useGlassSurface } from "@/liquid/glass";
import { resolveImageSrc } from "@/lib/image-utils";
import { focusPanel } from "./prefetch";
import "./meta.css";

/** Lets an editor walk through the list it was opened from. */
export interface EditorNav {
  /** 0-based position. */
  index: number;
  total: number;
  prevId?: string;
  nextId?: string;
  go: (id: string) => void;
}

export interface EditorSection {
  id: string;
  label: string;
  count?: number;
  dirty?: boolean;
  content: ReactNode;
}

export type SaveState = "idle" | "saving" | "saved" | { error: string };

export function EditorShell({ onClose, name, title, meta, ambient, art, facts, sections, section, onSection, changes, state, ready, failed, onRetry, onSave, nav }: {
  onClose: () => void;
  /** Accessible name of the dialog. */
  name: string;
  title: string;
  meta?: string;
  /** Picture whose colours fill the room behind the panel. */
  ambient: string | null | undefined;
  art: ReactNode;
  /** Read-only lines under the pictures. */
  facts: { label: string; value: ReactNode; title?: string }[];
  sections: EditorSection[];
  section: string;
  onSection: (id: string) => void;
  /** Number of unsaved fields. */
  changes: number;
  state: SaveState;
  ready: boolean;
  failed: boolean;
  onRetry: () => void;
  /** Resolves to false when nothing was saved (invalid or failed). */
  onSave: () => Promise<boolean>;
  nav?: EditorNav;
}) {
  const t = useTranslations("metaEdit");
  const tc = useTranslations("common");
  const glass = useGlassSurface("panel");
  const body = useRef<HTMLDivElement>(null);
  const keep = useRef<HTMLButtonElement>(null);
  /** What to do once the unsaved changes are dealt with. */
  const [ask, setAsk] = useState<{ then: () => void } | null>(null);
  const saving = state === "saving";
  const active = sections.find((s) => s.id === section) ?? sections[0];

  const leave = (then: () => void) => {
    if (saving) return;
    if (changes) {
      setAsk({ then });
      requestAnimationFrame(() => keep.current?.focus());
    } else then();
  };
  const go = (id: string | undefined) => {
    if (id && nav)
      leave(() => {
        body.current?.scrollTo(0, 0);
        nav.go(id);
      });
  };
  const save = async (then?: () => void) => {
    if (saving || !ready) return;
    if (changes && !(await onSave())) {
      setAsk(null);
      return;
    }
    setAsk(null);
    then?.();
  };
  const primary = () => save(nav ? undefined : onClose);

  const key = (e: KeyboardEvent) => {
    e.stopPropagation();
    const mod = e.ctrlKey || e.metaKey;
    if (mod && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "s") {
      e.preventDefault();
      void save();
    } else if (mod && e.key === "Enter") {
      e.preventDefault();
      void save(nav ? (nav.nextId ? () => nav.go(nav.nextId!) : undefined) : onClose);
    } else if (e.altKey && !mod && nav && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
      e.preventDefault();
      go(e.key === "ArrowLeft" ? nav.prevId : nav.nextId);
    }
  };

  return (
    <Radix.Root open onOpenChange={(o) => !o && leave(onClose)}>
      <Radix.Portal>
        <Radix.Overlay className="mt-room">
          <Ambient src={ambient} />
        </Radix.Overlay>
        <Radix.Content
          ref={glass}
          data-shape="panel"
          className="lg lg-dialog mt-editor"
          aria-describedby={undefined}
          onKeyDown={key}
          onClick={(e) => e.stopPropagation()}
          // A file dropped next to a slot must not navigate the browser away.
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => e.preventDefault()}
          onOpenAutoFocus={focusPanel}
          onEscapeKeyDown={(e) => {
            // An open suggestion list or the question itself takes Esc first.
            if (ask) setAsk(null);
            else if (!document.activeElement?.matches('[aria-expanded="true"]')) return;
            e.preventDefault();
          }}
          onInteractOutside={(e) => {
            if (ask) e.preventDefault();
          }}
        >
          <Radix.Title className="sr-only">{name}</Radix.Title>
          <aside className="mt-side">
            {art}
            <dl className="mt-facts">
              {facts.map((f) => (
                <div key={f.label} title={f.title}>
                  <dt>{f.label}</dt>
                  <dd>{f.value}</dd>
                </div>
              ))}
            </dl>
          </aside>

          <header className="mt-head">
            <div className="min-w-0 flex-1">
              <h2 title={title}>
                <b>{title}</b>
                {meta && <span>{meta}</span>}
              </h2>
            </div>
            {nav && (
              <div className="mt-nav">
                <button type="button" className="focus-ring" disabled={!nav.prevId} onClick={() => go(nav.prevId)} title={`${t("prev")} (Alt+←)`} aria-label={t("prev")}>
                  <ChevronLeft />
                </button>
                <span>
                  {nav.index + 1}
                  <i>/{nav.total}</i>
                </span>
                <button type="button" className="focus-ring" disabled={!nav.nextId} onClick={() => go(nav.nextId)} title={`${t("next")} (Alt+→)`} aria-label={t("next")}>
                  <ChevronRight />
                </button>
              </div>
            )}
            <button type="button" className="mt-x focus-ring" onClick={() => leave(onClose)} title={`${t("close")} (Esc)`} aria-label={t("close")}>
              <X />
            </button>
          </header>

          {sections.length > 1 && (
            <GlassSegmented
              variant="quiet"
              size="sm"
              className="mt-tabs"
              label={t("sections")}
              value={active.id}
              onChange={(id) => {
                onSection(id);
                body.current?.scrollTo(0, 0);
              }}
              items={sections.map((s) => ({
                value: s.id,
                label: (
                  <>
                    {s.label}
                    {s.count !== undefined && <span className="mt-tab-count">{s.count}</span>}
                    {s.dirty && <i className="mt-dot" />}
                  </>
                ),
              }))}
            />
          )}

          <div ref={body} className="mt-body" data-loading={!ready || undefined} data-ask={ask ? "" : undefined} inert={!ready || !!ask}>
            {failed ? (
              <div className="mt-failed">
                {t("loadFailed")}
                <Button variant="outline" onClick={onRetry}>
                  {t("retry")}
                </Button>
              </div>
            ) : (
              active.content
            )}
          </div>

          <footer className="mt-foot" data-ask={ask ? "" : undefined}>
            {ask ? (
              <>
                <p className="mt-status" role="alert">
                  <i className="mt-dot" />
                  {t("unsavedAsk", { count: changes })}
                </p>
                <Button
                  variant="ghost"
                  onClick={() => {
                    setAsk(null);
                    ask.then();
                  }}
                >
                  {t("discard")}
                </Button>
                <Button variant="outline" onClick={() => setAsk(null)}>
                  {t("keepEditing")}
                </Button>
                <Button ref={keep} disabled={saving} onClick={() => void save(ask.then)}>
                  {tc("save")}
                </Button>
              </>
            ) : (
              <>
                <Status state={state} changes={changes} />
                {nav?.nextId && (
                  <Button variant="outline" className="mt-save-next" disabled={saving || !changes} title="Ctrl+Enter" onClick={() => void save(() => nav.go(nav.nextId!))}>
                    {t("saveNext")}
                  </Button>
                )}
                <Button className="min-w-20" disabled={saving || !changes} title="Ctrl+S" onClick={() => void primary()}>
                  {tc("save")}
                </Button>
              </>
            )}
          </footer>
        </Radix.Content>
      </Radix.Portal>
    </Radix.Root>
  );
}

function Status({ state, changes }: { state: SaveState; changes: number }) {
  const t = useTranslations("metaEdit");
  if (typeof state === "object")
    return (
      <p className="mt-status" data-tone="error" role="alert">
        <AlertCircle />
        {state.error}
      </p>
    );
  return (
    <p className="mt-status" role="status">
      {state === "saving" ? (
        <>
          <Loader2 className="animate-spin" />
          {t("saving")}
        </>
      ) : changes ? (
        <>
          <i className="mt-dot" />
          {t("unsaved", { count: changes })}
        </>
      ) : (
        state === "saved" && (
          <>
            <Check />
            {t("saved")}
          </>
        )
      )}
    </p>
  );
}

/** The film's own colours, far out of focus; cross-fades when the record changes. */
export function Ambient({ src }: { src: string | null | undefined }) {
  const url = src ? (src.startsWith("data:") ? src : resolveImageSrc(src, 96)) : null;
  const [layers, setLayers] = useState<{ now: string | null; before: string | null }>({ now: url, before: null });
  // `undefined` = still loading: hold the previous film's colours meanwhile.
  if (src !== undefined && url !== layers.now) setLayers({ now: url, before: layers.now });
  return (
    <div className="mt-ambient" aria-hidden>
      {[layers.before, layers.now].map(
        // eslint-disable-next-line @next/next/no-img-element
        (u, i) => u && (i === 1 || u !== layers.now) && <img key={u} src={u} alt="" data-on={i === 1 || undefined} data-gone={!layers.now || undefined} />,
      )}
    </div>
  );
}
