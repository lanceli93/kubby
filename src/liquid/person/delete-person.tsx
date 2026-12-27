"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { fetchOk } from "@/components/shared/use-error-toast";

interface Props {
  id: string;
  name: string;
  onClose: () => void;
  onDeleted: () => void;
  onError: () => void;
}

export function DeletePersonDialog({ id, name, onClose, onDeleted, onError }: Props) {
  const t = useTranslations("person");
  const tc = useTranslations("common");
  const [files, setFiles] = useState(false);
  const remove = useMutation({
    mutationFn: () => fetchOk(`/api/people/${id}${files ? "?deleteFiles=true" : ""}`, { method: "DELETE" }),
    onSuccess: onDeleted,
    onError: () => {
      onClose();
      onError();
    },
  });
  return (
    <Dialog open onOpenChange={(o) => !o && !remove.isPending && onClose()}>
      <DialogContent className="sm:max-w-[26rem]" showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>{t("deleteNamed", { name })}</DialogTitle>
          <DialogDescription>{t("confirmDeletePerson")}</DialogDescription>
        </DialogHeader>
        <label className="flex cursor-pointer items-start gap-2.5 text-sm">
          <input type="checkbox" checked={files} onChange={(e) => setFiles(e.target.checked)} className="mt-0.5 h-4 w-4 accent-destructive" />
          <span>
            {t("deleteLocalFiles")}
            {files && <span className="mt-1 block text-[0.84rem] text-destructive">{t("deleteLocalFilesWarning")}</span>}
          </span>
        </label>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose} disabled={remove.isPending}>{tc("cancel")}</Button>
          <Button variant="destructive" onClick={() => remove.mutate()} disabled={remove.isPending}>{t("deletePerson")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
