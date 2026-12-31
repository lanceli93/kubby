import { Suspense, type ReactNode } from "react";
import { PhotosArea } from "@/liquid/photos/photos-area";

// The area draws all its pages itself (see photos-area.tsx); the page files
// below only make the addresses exist.
export default function PhotosLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <Suspense>
        <PhotosArea />
      </Suspense>
      {children}
    </>
  );
}
