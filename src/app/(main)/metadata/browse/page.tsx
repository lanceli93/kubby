import { Suspense } from "react";
import { MetadataBrowser } from "@/liquid/meta/browse";

export default function MetadataBrowsePage() {
  return (
    <Suspense>
      <MetadataBrowser />
    </Suspense>
  );
}
