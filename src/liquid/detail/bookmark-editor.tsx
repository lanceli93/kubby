"use client";

import { useState, type CSSProperties } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { BUILTIN_BOOKMARK_ICONS } from "@/lib/bookmark-icons";
import { resolveImageSrc } from "@/lib/image-utils";
import { AreaField, ChipField } from "@/liquid/meta/fields";
import "@/liquid/meta/meta.css";
import { clock } from "./format";
import type { BookmarkLook } from "./bookmark-look";
import type { BookmarkEdit } from "./use-bookmarks";
import type { Bookmark, CustomIcon } from "./types";
import styles from "./detail.module.css";

interface Props {
  bookmark: Bookmark;
  /** Which disc or episode it is in, where there are several. */
  place: string | null;
  look: (type: string | null | undefined) => BookmarkLook;
  custom: CustomIcon[];
  /** Icon types switched off in the preferences. */
  disabled?: string[];
  onSave: (edit: BookmarkEdit) => void;
  onRemove: () => void;
  onClose: () => void;
}

/** Type, tags and note of one bookmark, under its picture. */
export function BookmarkEditor({ bookmark: b, place, look, custom, disabled, onSave, onRemove, onClose }: Props) {
  const t = useTranslations("detail");
  const tm = useTranslations("movies");
  const tc = useTranslations("common");
  const [icon, setIcon] = useState(b.iconType || "bookmark");
  const [tags, setTags] = useState(b.tags ?? []);
  const [note, setNote] = useState(b.note ?? "");
  // a type that is switched off stays available on the bookmark that has it
  const kinds = [...BUILTIN_BOOKMARK_ICONS.map((i) => i.id), ...custom.map((c) => c.id)].filter((id) => id === b.iconType || !disabled?.includes(id));
  const save = () => {
    onSave({ iconType: icon, tags, note: note.trim() });
    onClose();
  };
  const wide = (b.thumbnailAspect ?? 16 / 9) >= 1;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        aria-describedby={undefined}
        className={styles.editor}
        showCloseButton={false}
        data-wide={wide || undefined}
        onOpenAutoFocus={(e) => e.preventDefault()}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) save();
        }}
      >
        {b.thumbnailPath && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={resolveImageSrc(b.thumbnailPath, 960)} alt="" className={styles.editorShot} />
        )}
        <div className={styles.editorForm}>
          <DialogTitle className="flex items-baseline gap-3">
            {tm("editBookmark")}
            <span className={styles.editorTime}>{place ? `${place}  ` : ""}{clock(b.timestampSeconds)}</span>
          </DialogTitle>
          <div className="mt-icons" role="radiogroup" aria-label={tm("bookmarkType")}>
            {kinds.map((id) => {
              const l = look(id);
              return (
                <button key={id} type="button" role="radio" aria-checked={icon === id} className="focus-ring" style={{ "--ink": l.color } as CSSProperties} onClick={() => setIcon(id)}>
                  {l.icon}
                  <span>{l.label}</span>
                </button>
              );
            })}
          </div>
          <ChipField label={tm("bookmarkTags")} values={tags} onChange={setTags} />
          <AreaField label={tm("bookmarkNote")} value={note} onChange={setNote} rows={2} />
          <DialogFooter className="flex-row items-center">
            <Button
              variant="ghost" className="mr-auto text-red-300"
              onClick={() => {
                onRemove();
                onClose();
              }}
            >
              {t("delete")}
            </Button>
            <Button variant="outline" onClick={onClose}>{tc("cancel")}</Button>
            <Button onClick={save}>{tc("save")}</Button>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  );
}
