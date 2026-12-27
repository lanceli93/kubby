"use client";

import { useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { BUILTIN_BOOKMARK_ICONS, getBuiltinIcon } from "@/lib/bookmark-icons";
import { resolveImageSrc } from "@/lib/image-utils";
import type { CustomIcon } from "./types";

/** Icons that read better filled at this size. */
const SOLID = new Set(["bookmark", "star", "zap", "heart", "message-square"]);

export interface BookmarkLook {
  label: string;
  /** #rrggbb */
  color: string;
  icon: React.ReactNode;
}

const HEX = /^#[0-9a-f]{6}$/i;

/** Icon, colour and name of a bookmark type, built in or uploaded. */
export function useBookmarkLook() {
  const t = useTranslations("personalMetadata");
  const { data: custom } = useQuery<CustomIcon[]>({
    queryKey: ["bookmark-icons"],
    queryFn: async () => {
      const r = await fetch("/api/settings/bookmark-icons");
      if (!r.ok) throw new Error("bookmark icons");
      return r.json();
    },
  });
  const look = useCallback(
    (type: string | null | undefined): BookmarkLook => {
      const own = custom?.find((c) => c.id === type);
      if (own)
        return {
          label: own.label, color: own.dotColor && HEX.test(own.dotColor) ? own.dotColor : "#d4d4e0",
          // eslint-disable-next-line @next/next/no-img-element
          icon: <img src={resolveImageSrc(own.imagePath)} alt="" draggable={false} />,
        };
      const b = getBuiltinIcon(type ?? "bookmark") ?? BUILTIN_BOOKMARK_ICONS[0];
      const Icon = b.icon;
      return { label: t(`builtinIcon_${b.id}`), color: b.hexColor, icon: <Icon strokeWidth={2.4} fill={SOLID.has(b.id) ? "currentColor" : "none"} /> };
    },
    [custom, t],
  );
  return { look, custom: custom ?? NONE };
}
const NONE: CustomIcon[] = [];
