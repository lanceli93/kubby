import { Suspense } from "react";
import { LiquidWall } from "@/liquid/wall/liquid-wall";

export default function HomePage() {
  return (
    <Suspense>
      <LiquidWall />
    </Suspense>
  );
}
