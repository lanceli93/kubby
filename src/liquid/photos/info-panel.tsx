"use client";

import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { Download, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { fetchJsonOrThrow } from "@/lib/photos/fetch-json";
import { Glass } from "../glass";
import { duration, fileSize, useFormat } from "./format";
import { fileOf, type PhotoItem } from "./types";
import styles from "./photos.module.css";

export interface PhotoDetail {
  id: string;
  libraryId: string;
  fileName: string;
  folderPath: string;
  isVideo: boolean;
  takenAt: number | null;
  width: number | null;
  height: number | null;
  durationSeconds: number | null;
  videoCodec: string | null;
  fileSize: number | null;
  cameraMake: string | null;
  cameraModel: string | null;
  gpsLat: number | null;
  gpsLng: number | null;
  exif: Record<string, unknown> | null;
}

export const detailQuery = (id: string) => ({ queryKey: ["photo", id], queryFn: () => fetchJsonOrThrow<PhotoDetail>(`/api/photos/${id}`) });

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null);
const round = (n: number, d = 1) => String(Math.round(n * 10 ** d) / 10 ** d);

/** "ƒ/1.8 · 1/120 s · ISO 100 · 26 mm" */
function exposure(e: Record<string, unknown> | null): string {
  if (!e) return "";
  const f = num(e.FNumber), s = num(e.ExposureTime), iso = num(e.ISO) ?? num(e.ISOSpeedRatings), mm = num(e.FocalLength), full = num(e.FocalLengthIn35mmFormat);
  return [
    f && `ƒ/${round(f)}`,
    s && (s >= 0.4 ? `${round(s)} s` : `1/${Math.round(1 / s)} s`),
    iso && `ISO ${iso}`,
    mm && `${round(mm)} mm${full && Math.abs(full - mm) > 1 ? ` (${full} mm)` : ""}`,
  ].filter(Boolean).join(" · ");
}

/** "31.2304° N, 121.4737° E" */
const place = (lat: number, lng: number) => `${Math.abs(lat).toFixed(5)}° ${lat < 0 ? "S" : "N"}, ${Math.abs(lng).toFixed(5)}° ${lng < 0 ? "W" : "E"}`;

/** What is known about a photo: at the side, from below on a phone. */
export function InfoPanel({ item, onClose }: { item: PhotoItem; onClose: () => void }) {
  const t = useTranslations("photos");
  const f = useFormat();
  const { id } = item;
  const { data } = useQuery(detailQuery(id));
  const d: Partial<PhotoDetail> & PhotoItem = data ? { ...item, ...data, takenAt: data.takenAt ?? item.takenAt } : item;
  const make = d.cameraMake ?? "";
  const model = d.cameraModel ?? "";
  const camera = model.toLowerCase().startsWith(make.toLowerCase()) ? model : `${make} ${model}`;
  const lens = typeof d.exif?.LensModel === "string" ? d.exif.LensModel : "";
  const shot = exposure(d.exif ?? null);
  const pixels = d.width && d.height ? d.width * d.height : 0;
  return (
    <Glass as="aside" shape="panel" data-chrome aria-label={t("infoTitle")} className={styles.info}>
      <header>
        <div>
          <h2>{f.longDay(d.takenAt)}</h2>
          <p>{f.time(d.takenAt)}</p>
        </div>
        <button type="button" className={`focus-ring ${styles.tool}`} aria-label={t("close")} onClick={onClose}>
          <X />
        </button>
      </header>
      <dl>
          {camera.trim() && (
            <Fact label={t("infoCamera")}>
              {camera}
              {lens && <small>{lens}</small>}
              {shot && <small>{shot}</small>}
            </Fact>
          )}
          <Fact label={t("infoDimensions")}>
            {[d.width && d.height ? `${d.width} × ${d.height}` : null, d.isVideo && d.durationSeconds != null ? duration(d.durationSeconds) : null].filter(Boolean).join(" · ") || "–"}
            <small>{[!d.isVideo && pixels > 5e5 ? `${round(pixels / 1e6)} MP` : null, d.isVideo ? d.videoCodec?.toUpperCase() : null, d.fileSize != null ? fileSize(d.fileSize) : null].filter(Boolean).join(" · ")}</small>
          </Fact>
          {d.gpsLat != null && d.gpsLng != null && <Fact label={t("infoGps")}>{place(d.gpsLat, d.gpsLng)}</Fact>}
          <Fact label={t("infoFileName")}>
            {d.fileName}
            {d.folderPath && <small>{d.folderPath}</small>}
          </Fact>
      </dl>
      <Button asChild variant="outline" className="w-full">
        <a href={`${fileOf(id)}?original=1`} download>
          <Download />
          {t("downloadOriginal")}
        </a>
      </Button>
    </Glass>
  );
}

const Fact = ({ label, children }: { label: string; children: ReactNode }) => (
  <div>
    <dt>{label}</dt>
    <dd>{children}</dd>
  </div>
);
