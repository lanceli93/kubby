"use client";

import { Check, AlertCircle } from "lucide-react";
import { useGlassSurface } from "@/liquid/glass";

interface GlassToastProps {
  visible: boolean;
  success?: boolean;
  position?: "bottom" | "top";
  className?: string;
  children: React.ReactNode;
}

export function GlassToast({ visible, success = true, position = "bottom", className, children }: GlassToastProps) {
  const glass = useGlassSurface("panel");
  if (!visible) return null;

  return (
    <div
      ref={glass}
      data-shape="panel"
      role="alert"
      aria-live="polite"
      className={`lg lg-toast fixed left-1/2 -translate-x-1/2 z-50 flex items-center gap-2.5 rounded-xl border border-white/[0.08] bg-[#0a0a0f]/70 px-5 py-3 text-sm font-medium text-foreground shadow-[0_8px_32px_rgba(0,0,0,0.4)] backdrop-blur-2xl ring-1 ring-white/[0.06] ${
        position === "top"
          ? "top-[calc(1.5rem+env(safe-area-inset-top))]"
          : "bottom-[calc(1.5rem+env(safe-area-inset-bottom))]"
      } ${className || ""}`}
    >
      {success ? (
        <Check className="h-4 w-4 flex-shrink-0 text-primary" />
      ) : (
        <AlertCircle className="h-4 w-4 flex-shrink-0 text-red-400" />
      )}
      {children}
    </div>
  );
}
