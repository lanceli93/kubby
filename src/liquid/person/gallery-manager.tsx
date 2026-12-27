"use client";

import { useEffect, useMemo, useRef, useState, type DragEvent, type InputHTMLAttributes } from "react";
import { createPortal } from "react-dom";
import { useTranslations } from "next-intl";
import {
  DndContext, DragOverlay, KeyboardSensor, MeasuringStrategy, MouseSensor, TouchSensor, closestCenter, useSensor, useSensors, type DragEndEvent,
} from "@dnd-kit/core";
import { SortableContext, rectSortingStrategy, sortableKeyboardCoordinates, useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ArrowUpToLine, FolderOpen, ImageIcon, MoreHorizontal, Trash2, Upload, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { resolveImageSrc } from "@/lib/image-utils";
import { cn } from "@/lib/utils";
import { PhotoLightbox } from "./photo-lightbox";
import type { Gallery, Photo } from "./use-gallery";
import styles from "./person.module.css";

const thumb = (p: Photo) => resolveImageSrc(p.path, 360);

interface Props {
  gallery: Gallery;
  name: string;
  /** Portrait and backdrop are shared data, so only admins may replace them. */
  admin: boolean;
  onClose: () => void;
}

/** Upload, sort, delete, and use a photo as portrait or backdrop. */
export function GalleryManager({ gallery, name, admin, onClose }: Props) {
  const t = useTranslations("person");
  const { photos, upload, setting } = gallery;
  const files = useRef<HTMLInputElement>(null);
  const folder = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const [viewing, setViewing] = useState<number | null>(null);
  const [doomed, setDoomed] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [hovering, setHovering] = useState(false); // files held over the panel
  const ids = useMemo(() => photos.map((p) => p.filename), [photos]);

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 260, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates, keyboardCodes: { start: ["Space"], cancel: ["Escape"], end: ["Space", "Enter"] } }),
  );

  useEffect(() => {
    if (!note) return;
    const timer = setTimeout(() => setNote(""), 2600);
    return () => clearTimeout(timer);
  }, [note]);

  const pick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const list = [...(e.target.files ?? [])];
    e.target.value = "";
    if (list.length) void gallery.add(list);
  };
  const withFiles = (e: DragEvent) => e.dataTransfer.types.includes("Files");
  const drop = (e: DragEvent) => {
    if (!withFiles(e)) return;
    e.preventDefault();
    setHovering(false);
    void gallery.add(e.dataTransfer.files);
  };
  const landed = ({ active, over }: DragEndEvent) => {
    setDragging(null);
    if (over && over.id !== active.id) void gallery.move(String(active.id), ids.indexOf(String(over.id)));
  };
  const applyAs = async (p: Photo, type: "poster" | "fanart") => {
    if (await gallery.applyAs(p, type)) setNote(type === "poster" ? t("setAsPortraitDone") : t("setAsBackdropDone"));
  };

  const held = dragging ? photos.find((p) => p.filename === dragging) : null;
  const status = upload ? t("uploading", upload) : note || (photos.length > 1 ? t("galleryHint") : "");
  const busy = viewing != null || dragging != null;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        className={cn(styles.manager, "sm:max-w-none")}
        onInteractOutside={(e) => busy && e.preventDefault()}
        onEscapeKeyDown={(e) => busy && e.preventDefault()}
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          (e.currentTarget as HTMLElement).focus({ preventScroll: true });
        }}
        onDragOver={(e) => {
          if (!withFiles(e)) return;
          e.preventDefault();
          setHovering(true);
        }}
        onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setHovering(false)}
        onDrop={drop}
      >
        <header className={styles.managerHead}>
          <div className="min-w-0">
            <DialogTitle className="truncate text-[1.25rem] leading-tight font-[660]">{t("photosOf", { name })}</DialogTitle>
            <DialogDescription className="mt-1 min-h-[1.3em] text-[0.86rem]" aria-live="polite">
              {[photos.length ? t("photosCount", { count: photos.length }) : null, status].filter(Boolean).join("　")}
            </DialogDescription>
          </div>
          <div className={styles.managerActions}>
            <Button variant="outline" className="hidden md:inline-flex" disabled={!!upload} onClick={() => folder.current?.click()}>
              <FolderOpen />
              {t("uploadFolder")}
            </Button>
            <Button disabled={!!upload} onClick={() => files.current?.click()}>
              <Upload />
              {t("uploadPhotos")}
            </Button>
          </div>
          <input ref={files} type="file" accept="image/*" multiple hidden onChange={pick} />
          <input ref={folder} type="file" hidden onChange={pick} {...({ webkitdirectory: "" } as InputHTMLAttributes<HTMLInputElement>)} />
        </header>

        <div className={styles.managerBody}>
          {photos.length === 0 ? (
            <button type="button" className={cn(styles.dropzone, "focus-ring")} onClick={() => files.current?.click()} disabled={!!upload}>
              <Upload />
              <b>{t("dropPhotos")}</b>
              <span>{t("noPhotosHint")}</span>
            </button>
          ) : (
            <DndContext
              sensors={sensors}
              collisionDetection={closestCenter}
              measuring={{ droppable: { strategy: MeasuringStrategy.WhileDragging } }}
              onDragStart={(e) => setDragging(String(e.active.id))}
              onDragEnd={landed}
              onDragCancel={() => setDragging(null)}
            >
              <SortableContext items={ids} strategy={rectSortingStrategy}>
                <div className={styles.grid}>
                  {photos.map((p, i) => (
                    <Thumb
                      key={p.filename}
                      photo={p}
                      index={i}
                      name={name}
                      admin={admin}
                      busy={setting === p.filename}
                      quiet={!!dragging}
                      onView={() => setViewing(i)}
                      onFirst={() => void gallery.move(p.filename, 0)}
                      onDelete={() => setDoomed(p.filename)}
                      onUseAs={(type) => void applyAs(p, type)}
                    />
                  ))}
                </div>
              </SortableContext>
              {/* the dialog is transformed, so the overlay lives in <body> */}
              {createPortal(
                <DragOverlay zIndex={99} dropAnimation={{ duration: 160, easing: "cubic-bezier(.2,.9,.25,1)" }}>
                  {held && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={thumb(held)} alt="" className={styles.held} draggable={false} />
                  )}
                </DragOverlay>,
                document.body,
              )}
            </DndContext>
          )}
        </div>
        {hovering && <div className={styles.dropHint}>{t("dropToAdd")}</div>}

        {viewing != null && photos[viewing] && <PhotoLightbox images={photos} index={viewing} name={name} onIndex={setViewing} onClose={() => setViewing(null)} />}
        <ConfirmDialog
          open={doomed != null}
          onOpenChange={(o) => !o && setDoomed(null)}
          title={t("deletePhoto")}
          description={t("confirmDeletePhoto")}
          onConfirm={() => doomed && void gallery.remove(doomed)}
        />
      </DialogContent>
    </Dialog>
  );
}

function Thumb({ photo, index, name, admin, busy, quiet, onView, onFirst, onDelete, onUseAs }: {
  photo: Photo;
  index: number;
  name: string;
  admin: boolean;
  busy: boolean;
  quiet: boolean;
  onView: () => void;
  onFirst: () => void;
  onDelete: () => void;
  onUseAs: (type: "poster" | "fanart") => void;
}) {
  const t = useTranslations("person");
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: photo.filename });
  return (
    <div ref={setNodeRef} className={styles.thumb} data-held={isDragging || undefined} data-busy={busy || undefined} data-quiet={quiet || undefined} style={{ transform: CSS.Translate.toString(transform), transition }}>
      <button type="button" ref={setActivatorNodeRef} {...attributes} {...listeners} className={cn(styles.face, "focus-ring")} aria-label={t("photoOf", { name, index: index + 1 })} onClick={onView}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={thumb(photo)} alt="" loading="lazy" decoding="async" draggable={false} />
      </button>
      {index === 0 && <span className={styles.coverTag}>{t("cover")}</span>}
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <button type="button" className={cn(styles.thumbMenu, "focus-ring")} aria-label={t("photoActions")}>
            <MoreHorizontal />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-44">
          {index > 0 && (
            <DropdownMenuItem onClick={onFirst}>
              <ArrowUpToLine className="h-4 w-4" />
              {t("makeCover")}
            </DropdownMenuItem>
          )}
          {admin && (
            <>
              <DropdownMenuItem onClick={() => onUseAs("poster")}>
                <UserRound className="h-4 w-4" />
                {t("setAsPortrait")}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => onUseAs("fanart")}>
                <ImageIcon className="h-4 w-4" />
                {t("setAsBackdrop")}
              </DropdownMenuItem>
            </>
          )}
          {(index > 0 || admin) && <DropdownMenuSeparator />}
          <DropdownMenuItem variant="destructive" onClick={onDelete}>
            <Trash2 className="h-4 w-4" />
            {t("deletePhoto")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
