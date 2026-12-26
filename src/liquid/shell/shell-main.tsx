"use client";

import { usePathname } from "next/navigation";
import { useUiMode } from "./liquid-root";
import { shellRoute } from "./routes";

/** The <main> of the app shell. */
export function ShellMain({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  if (useUiMode() === "classic")
    return <main className="flex-1 overflow-hidden pb-14 md:pb-0">{children}</main>;
  return (
    <main className="lq-main" data-bleed={shellRoute(pathname, null).bleed || undefined}>
      {children}
    </main>
  );
}
