"use client";

import type { MouseEventHandler, ReactNode } from "react";
import { useUnderSlab } from "@/liquid/stage/hooks";
import styles from "./detail.module.css";

interface Props {
  id: string;
  title: string;
  count?: number;
  /** Next to the title: what is shown below. */
  aside?: ReactNode;
  onContextMenu?: MouseEventHandler;
  children: ReactNode;
}

/** One part of the page below the first screen. */
export function Section({ id, title, count, aside, onContextMenu, children }: Props) {
  const under = useUnderSlab<HTMLHeadingElement>(); // a lifted picture may lie over it
  const heading = (
    <h2 ref={under}>
      {title}
      {!!count && <small>{count}</small>}
    </h2>
  );
  return (
    <section data-section={id} className={styles.section} aria-label={title} onContextMenu={onContextMenu}>
      {aside ? <header>{heading}{aside}</header> : heading}
      {children}
    </section>
  );
}
