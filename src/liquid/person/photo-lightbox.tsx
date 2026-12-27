"use client";

import { createPortal } from "react-dom";
import { PhotoViewer } from "@/liquid/book/photo-viewer";
import type { BookImage } from "@/liquid/book";
import styles from "./person.module.css";

/** The book's photo viewer on its own, for the thumbnails and the portrait. */
export function PhotoLightbox(props: { images: BookImage[]; index: number; name: string; onIndex: (i: number) => void; onClose: () => void }) {
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={props.name} className={styles.lightbox}>
      <PhotoViewer {...props} />
    </div>,
    document.body,
  );
}
