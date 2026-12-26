import { Suspense } from "react";
import { LiquidWall } from "@/liquid/wall/liquid-wall";

export default function MovieBrowsePage() {
  return (
    <Suspense>
      <LiquidWall />
    </Suspense>
  );
}
