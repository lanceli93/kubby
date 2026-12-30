"use client";

import { useParams } from "next/navigation";
import { TvPersonPage } from "@/liquid/person/tv-person-page";

export default function TvPersonDetailPage() {
  const { id } = useParams<{ id: string }>();
  return <TvPersonPage key={id} id={id} />;
}
