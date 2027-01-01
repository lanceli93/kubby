import { Suspense } from "react";
import { MusicWall } from "@/liquid/wall/music-wall";

export default function MusicHomePage() {
  return (
    <Suspense>
      <MusicWall />
    </Suspense>
  );
}
