import { Suspense } from "react";
import { TvWall } from "@/liquid/wall/tv-wall";

export default function TvBrowsePage() {
  return (
    <Suspense>
      <TvWall />
    </Suspense>
  );
}
