"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

/** Also for shows, with their own `words`. */
export function DeleteFilm({ title, words, onConfirm, onClose }: {
  title: string;
  words?: { text: string; files: string; warning: string };
  onConfirm: (files: boolean) => void;
  onClose: () => void;
}) {
  const t = useTranslations("detail");
  const tm = useTranslations("movies");
  const tc = useTranslations("common");
  const [files, setFiles] = useState(false);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent showCloseButton={false} className="gap-5 sm:max-w-[26rem]" onKeyDown={(e) => e.stopPropagation()}>
        <DialogHeader className="text-left">
          <DialogTitle className="leading-snug">{t("deleteTitle", { title })}</DialogTitle>
          <DialogDescription className="text-[0.93rem] leading-relaxed text-[var(--lq-text-2)]">{words?.text ?? tm("confirmDeleteMovie")}</DialogDescription>
        </DialogHeader>
        <label className="flex cursor-pointer items-start gap-2.5 text-[0.93rem]">
          <input type="checkbox" checked={files} onChange={(e) => setFiles(e.target.checked)} className="mt-0.5" />
          <span>
            {words?.files ?? tm("deleteLocalFiles")}
            {files && <span className="mt-1 block text-[0.85rem] leading-snug text-red-300">{words?.warning ?? tm("deleteLocalFilesWarning")}</span>}
          </span>
        </label>
        <DialogFooter className="flex-row justify-end">
          <Button variant="ghost" onClick={onClose}>{tc("cancel")}</Button>
          <Button
            variant="destructive"
            onClick={() => {
              onConfirm(files);
              onClose();
            }}
          >
            {tm("deleteMovie")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
