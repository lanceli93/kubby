"use client";

import { useParams } from "next/navigation";
import { AlbumPage } from "@/liquid/music/album-page";

export default function AlbumDetailPage() {
  const { id } = useParams<{ id: string }>();
  return <AlbumPage key={id} id={id} />;
}
