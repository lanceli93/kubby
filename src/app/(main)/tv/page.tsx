import { Suspense } from "react";
import { TvWall } from "@/liquid/wall/tv-wall";

export default function TvHomePage() {
  return (
    <Suspense>
      <TvWall />
    </Suspense>
  );
}
