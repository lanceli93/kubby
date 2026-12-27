"use client";

import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export function LiquidConfirm({ open, onOpenChange, title, description, onConfirm, confirmLabel, busy }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  onConfirm: () => void;
  confirmLabel?: string;
  /** Keeps the dialog open while the action runs. */
  busy?: boolean;
}) {
  const tc = useTranslations("common");
  return (
    <Dialog open={open} onOpenChange={(o) => !busy && onOpenChange(o)}>
      <DialogContent showCloseButton={false} className="gap-5 sm:max-w-[25rem]" onKeyDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()}>
        <DialogHeader className="text-left">
          <DialogTitle className="leading-snug">{title}</DialogTitle>
          <DialogDescription className="text-[0.93rem] leading-relaxed text-[var(--lq-text-2)]">{description}</DialogDescription>
        </DialogHeader>
        <DialogFooter className="flex-row justify-end">
          <Button variant="ghost" disabled={busy} onClick={() => onOpenChange(false)}>
            {tc("cancel")}
          </Button>
          <Button
            variant="destructive"
            disabled={busy}
            onClick={() => {
              onConfirm();
              if (busy === undefined) onOpenChange(false);
            }}
          >
            {confirmLabel ?? tc("confirm")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
