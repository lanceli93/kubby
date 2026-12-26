import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Shared frame of the sign-in and first-run screens: one quiet panel on the
 * page, no glow, no gradient, same type scale as the settings pages.
 */
export function AuthPanel({
  children,
  wide,
  className,
}: {
  children: ReactNode;
  wide?: boolean;
  className?: string;
}) {
  return (
    <div className="h-full overflow-y-auto">
      <div className="flex min-h-full items-center justify-center px-4 py-10">
        <div
          className={cn(
            "flex w-full flex-col gap-6 rounded-[1.6rem] bg-white/[0.04] px-7 py-9 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] sm:px-10 sm:py-11",
            wide ? "max-w-[32rem]" : "max-w-[28rem]",
            className,
          )}
        >
          <h1 className="text-center text-[2rem] font-bold leading-none tracking-tight">Kubby</h1>
          {children}
        </div>
      </div>
    </div>
  );
}

/** Step dots: the current step is a longer pill. */
export function StepDots({ current, total = 4 }: { current: number; total?: number }) {
  return (
    <div className="flex items-center justify-center gap-1.5" role="img" aria-label={`${current} / ${total}`}>
      {Array.from({ length: total }, (_, i) => i + 1).map((i) => (
        <span
          key={i}
          className={cn(
            "h-1.5 rounded-full transition-all duration-150",
            i === current ? "w-5 bg-white/70" : i < current ? "w-1.5 bg-white/40" : "w-1.5 bg-white/[0.14]",
          )}
        />
      ))}
    </div>
  );
}
