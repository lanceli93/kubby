"use client";

import { useCallback, useRef, useState, type ReactNode } from "react";
import { RotateCcw } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { GlassToast } from "@/components/ui/glass-toast";
import { cn } from "@/lib/utils";

/**
 * Small building blocks shared by the settings-type pages (preferences,
 * system, profile). Content sits on the page / a LiquidSection, never on glass.
 */

/** A stack of rows divided by hairlines. */
export function Rows({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col divide-y divide-[var(--lq-hair)]", className)}>{children}</div>
  );
}

/** Title + hint on the left, control on the right. `stack` puts the control below. */
export function Row({
  title,
  desc,
  children,
  stack,
  className,
}: {
  title: ReactNode;
  desc?: ReactNode;
  children?: ReactNode;
  stack?: boolean;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex gap-x-6 gap-y-3 py-3.5 first:pt-0 last:pb-0",
        stack ? "flex-col" : "items-center justify-between",
        className,
      )}
    >
      <div className="min-w-0">
        <p className="text-[0.93rem] font-medium leading-snug text-foreground">{title}</p>
        {desc && <p className="mt-0.5 text-[0.84rem] leading-snug text-[var(--lq-text-2)]">{desc}</p>}
      </div>
      {children != null && <div className={cn(!stack && "shrink-0")}>{children}</div>}
    </div>
  );
}

/** Label above a field, with an optional hint underneath. */
export function Field({
  label,
  hint,
  children,
  className,
}: {
  label: ReactNode;
  hint?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={cn("flex flex-col gap-1.5", className)}>
      <span className="text-[0.84rem] font-medium text-[var(--lq-text-2)]">{label}</span>
      {children}
      {hint && <span className="text-[0.8rem] leading-snug text-[var(--lq-text-3)]">{hint}</span>}
    </label>
  );
}

/** Quiet "reset to defaults" button for the title row. */
export function ResetButton({ onClick }: { onClick: () => void }) {
  const t = useTranslations("common");
  return (
    <Button type="button" variant="ghost" size="sm" onClick={onClick} className="text-[var(--lq-text-2)]">
      <RotateCcw className="h-3.5 w-3.5" />
      {t("resetToDefaults")}
    </Button>
  );
}

/** The one primary button at the end of a form. */
export function SaveRow({ children }: { children: ReactNode }) {
  return <div className="flex justify-end">{children}</div>;
}

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  desc,
  onConfirm,
  confirmLabel,
  destructive,
  confirmDisabled,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  desc?: ReactNode;
  onConfirm: () => void;
  confirmLabel?: ReactNode;
  destructive?: boolean;
  confirmDisabled?: boolean;
}) {
  const t = useTranslations("common");
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[26rem]" showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {desc && <DialogDescription>{desc}</DialogDescription>}
        </DialogHeader>
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
            {t("cancel")}
          </Button>
          <Button type="button" variant={destructive ? "destructive" : "default"} onClick={onConfirm} disabled={confirmDisabled}>
            {confirmLabel ?? t("confirm")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Auto-dismissing toast. Render `node` anywhere in the page. */
export function useSettingsToast() {
  const [toast, setToast] = useState<{ text: string; success: boolean } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const show = useCallback((text: string, success = true) => {
    clearTimeout(timer.current);
    setToast({ text, success });
    timer.current = setTimeout(() => setToast(null), 2500);
  }, []);
  const node = (
    <GlassToast visible={!!toast} success={toast?.success}>
      {toast?.text}
    </GlassToast>
  );
  return { show, node };
}
