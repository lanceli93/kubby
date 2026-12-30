"use client";

import { useParams } from "next/navigation";
import { ShowPage } from "@/liquid/show/show-page";

export default function ShowDetailPage() {
  const { id } = useParams<{ id: string }>();
  return <ShowPage key={id} id={id} />;
}
