"use client";

import Link from "next/link";
import { resolveImageSrc } from "@/lib/image-utils";
import { getBuiltinIcon } from "@/lib/bookmark-icons";

export interface BookmarkSearchResult {
  id: string;
  timestampSeconds: number;
  discNumber?: number | null;
  iconType?: string | null;
  tags?: string[];
  note?: string | null;
  thumbnailPath?: string | null;
  thumbnailAspect?: number | null;
  createdAt: string;
  movieId: string;
  movieTitle: string;
  moviePosterPath?: string | null;
  movieYear?: number | null;
  matchReason: "tag" | "icon" | "note" | "movieTitle" | "actor";
}

export interface CustomIconData {
  id: string;
  label: string;
  imagePath: string;
  dotColor?: string;
}

function formatTimestamp(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  return `${h}:${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
}

function BookmarkIcon({ type, customIcons }: { type?: string | null; customIcons?: CustomIconData[] }) {
  const builtin = getBuiltinIcon(type || "bookmark");
  const custom = builtin ? undefined : customIcons?.find((c) => c.id === type);
  if (custom)
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={resolveImageSrc(custom.imagePath)} alt={custom.label} className="sr-bm-icon object-contain" />;
  const { icon: Icon, hexColor, id } = builtin ?? getBuiltinIcon("bookmark")!;
  return (
    <Icon
      aria-hidden
      className="sr-bm-icon"
      style={{ color: hexColor, fill: id === "star" || id === "heart" ? hexColor : "none" }}
    />
  );
}

interface BookmarkSearchCardProps {
  href: string;
  /** Opens in the external player instead of following `href`. */
  onLaunch?: () => void;
  seconds: number;
  iconType?: string | null;
  customIcons?: CustomIconData[];
  thumbnailPath?: string | null;
  aspect?: number | null;
  /** Shown when the bookmark has no picture of its own. */
  posterPath?: string | null;
  /** Film or episode; left out when the card already sits under its film. */
  title?: string;
  /** "Disc 2", "S1E3". */
  extra?: string;
  note?: string | null;
  tags?: string[];
}

/**
 * One bookmarked moment. Every card has the same footprint: a portrait picture
 * keeps the row height and moves its text to the side.
 */
export function BookmarkSearchCard({
  href,
  onLaunch,
  seconds,
  iconType,
  customIcons,
  thumbnailPath,
  aspect,
  posterPath,
  title,
  extra,
  note,
  tags,
}: BookmarkSearchCardProps) {
  const portrait = thumbnailPath ? (aspect ?? 1.78) < 1 : !!posterPath;
  const src = thumbnailPath ? resolveImageSrc(thumbnailPath, 480) : posterPath ? resolveImageSrc(posterPath, 360) : null;
  const text = note || (tags?.length ? tags.map((tag) => `#${tag}`).join(" ") : "");
  const time = formatTimestamp(seconds);
  return (
    <Link
      href={href}
      data-hit
      data-portrait={portrait || undefined}
      className="sr-bm focus-ring"
      title={[title, note, tags?.map((tag) => `#${tag}`).join(" ")].filter(Boolean).join("\n")}
      onClick={
        onLaunch &&
        ((e) => {
          e.preventDefault();
          onLaunch();
        })
      }
    >
      <span className="sr-bm-pic">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {src && <img src={src} alt="" loading="lazy" decoding="async" draggable={false} />}
      </span>
      <span className="sr-bm-text">
        <span className="sr-bm-time">
          <BookmarkIcon type={iconType} customIcons={customIcons} />
          {time}
          {extra && <span className="sr-dim">{extra}</span>}
        </span>
        {title && <span className="sr-bm-title">{title}</span>}
        {text && <span className="sr-bm-note">{text}</span>}
      </span>
    </Link>
  );
}
