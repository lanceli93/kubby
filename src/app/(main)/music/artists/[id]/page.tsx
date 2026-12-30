"use client";

import { useParams } from "next/navigation";
import { ArtistPage } from "@/liquid/music/artist-page";

export default function ArtistDetailPage() {
  const { id } = useParams<{ id: string }>();
  return <ArtistPage key={id} id={id} />;
}
