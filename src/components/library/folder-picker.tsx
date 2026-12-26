"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Folder, FolderOpen, ArrowUp, Loader2, HardDrive } from "lucide-react";

interface FolderPickerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelect: (path: string) => void;
}

interface BrowseResult {
  current: string;
  parent: string | null;
  directories: { name: string; path: string }[];
  isDriveList?: boolean;
}

const rowClass =
  "flex w-full cursor-pointer items-center gap-2.5 rounded-[0.7rem] px-3 py-2 text-left text-sm transition-colors hover:bg-white/[0.07]";

export function FolderPicker({ open, onOpenChange, onSelect }: FolderPickerProps) {
  const t = useTranslations("folderPicker");
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[34rem]">
        <DialogHeader>
          <DialogTitle>{t("selectFolder")}</DialogTitle>
        </DialogHeader>
        {/* Mounted only while open: every opening starts at the root. */}
        <Browser onCancel={() => onOpenChange(false)} onSelect={(p) => { onSelect(p); onOpenChange(false); }} />
      </DialogContent>
    </Dialog>
  );
}

async function fetchDir(dirPath: string | undefined): Promise<BrowseResult> {
  const params = dirPath ? `?path=${encodeURIComponent(dirPath)}` : "";
  let res: Response;
  try {
    res = await fetch(`/api/filesystem${params}`);
  } catch {
    throw new Error("Failed to connect");
  }
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || "Failed to browse");
  }
  return res.json();
}

function Browser({ onCancel, onSelect }: { onCancel: () => void; onSelect: (path: string) => void }) {
  const t = useTranslations("folderPicker");
  const [dirPath, setDirPath] = useState<string | undefined>(undefined);
  const { data, isFetching, error, isPlaceholderData } = useQuery<BrowseResult, Error>({
    queryKey: ["filesystem", dirPath ?? ""],
    queryFn: () => fetchDir(dirPath),
    staleTime: 0,
    gcTime: 0,
    retry: false,
    placeholderData: (prev) => prev,
  });
  const loading = isFetching && (!data || isPlaceholderData);
  const currentPath = data?.current ?? "";

  return (
    <>
      <div className="flex items-center gap-2.5 rounded-[0.8rem] bg-white/[0.055] px-3.5 py-2.5">
        {data?.isDriveList ? (
          <HardDrive className="h-4 w-4 flex-shrink-0 text-muted-foreground" />
        ) : (
          <FolderOpen className="h-4 w-4 flex-shrink-0 text-muted-foreground" />
        )}
        <span className="truncate font-mono text-[0.84rem] text-foreground" title={currentPath}>
          {currentPath || "…"}
        </span>
      </div>

      <div className="h-[19rem] overflow-y-auto rounded-[0.8rem] bg-white/[0.03] p-1.5">
        {loading && (
          <div className="flex h-full items-center justify-center">
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
          </div>
        )}

        {error && !loading && (
          <div className="flex h-full flex-col items-center justify-center gap-2 px-4 text-center text-sm text-destructive">
            {error.message}
            {dirPath && (
              <Button type="button" variant="ghost" size="sm" onClick={() => setDirPath(undefined)}>
                <ArrowUp className="h-4 w-4" />
                ..
              </Button>
            )}
          </div>
        )}

        {!loading && !error && data && (
          <div className="flex flex-col">
            {data.parent && (
              <button type="button" onClick={() => setDirPath(data.parent!)} className={`${rowClass} text-muted-foreground hover:text-foreground`}>
                <ArrowUp className="h-4 w-4" />
                ..
              </button>
            )}

            {data.directories.length === 0 && (
              <div className="px-4 py-8 text-center text-sm text-muted-foreground">{t("noSubdirectories")}</div>
            )}

            {data.directories.map((dir) => (
              <button type="button" key={dir.path} onClick={() => setDirPath(dir.path)} className={`${rowClass} text-foreground`}>
                <Folder className="h-4 w-4 flex-shrink-0 text-muted-foreground" />
                <span className="truncate">{dir.name}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onCancel}>
          {t("cancel")}
        </Button>
        <Button type="button" onClick={() => onSelect(currentPath)} disabled={!currentPath || data?.isDriveList || !!error}>
          {t("selectThisFolder")}
        </Button>
      </DialogFooter>
    </>
  );
}
