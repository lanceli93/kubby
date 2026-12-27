"use client";

import { useParams } from "next/navigation";
import { MovieDetail } from "@/liquid/detail/movie-detail";

export default function MovieDetailPage() {
  const { id } = useParams<{ id: string }>();
  return <MovieDetail key={id} id={id} />;
}
