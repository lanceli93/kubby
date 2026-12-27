import { Suspense } from "react";
import { SearchView } from "@/components/search/search-view";

export default function SearchPage() {
  return (
    <Suspense>
      <SearchView />
    </Suspense>
  );
}
