"use client";

import { useParams } from "next/navigation";
import { PersonPage } from "@/liquid/person/person-page";

export default function PersonDetailPage() {
  const { id } = useParams<{ id: string }>();
  return <PersonPage key={id} id={id} />;
}
