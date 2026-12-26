"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { AlertCircle, Folder, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { FolderPicker } from "@/components/library/folder-picker";
import { ConfirmDialog, Field } from "@/liquid/settings/kit";

export interface Library {
  id: string;
  name: string;
  type: string;
  folderPaths: string[];
  coverImage?: string | null;
  hasCustomCover?: boolean;
  scraperEnabled?: boolean;
  jellyfinCompat?: boolean;
  metadataLanguage?: string | null;
  movieCount?: number;
  lastScannedAt?: string | null;
}

const METADATA_LANGUAGES: { value: string; label: string }[] = [
  { value: "en", label: "English (default)" },
  { value: "zh-CN", label: "简体中文" },
  { value: "zh-TW", label: "繁體中文" },
  { value: "ja", label: "日本語" },
  { value: "ko", label: "한국어" },
  { value: "fr", label: "Français" },
  { value: "de", label: "Deutsch" },
  { value: "es", label: "Español" },
  { value: "pt-BR", label: "Português (Brasil)" },
  { value: "ru", label: "Русский" },
  { value: "it", label: "Italiano" },
  { value: "th", label: "ไทย" },
];

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** null = add a new library. */
  library: Library | null;
  /** Called after a successful save or a failure, so the page can show its toast. */
  onResult: (text: string, success: boolean) => void;
}

export function LibraryFormDialog({ open, onOpenChange, library, onResult }: Props) {
  const t = useTranslations("dashboard");
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[34rem]">
        <DialogHeader>
          <DialogTitle>{library ? t("editLibraryTitle") : t("addMediaLibraryTitle")}</DialogTitle>
        </DialogHeader>
        {/* Mounted only while open, so every opening starts from fresh state. */}
        <LibraryForm library={library} onClose={() => onOpenChange(false)} onResult={onResult} />
      </DialogContent>
    </Dialog>
  );
}

function LibraryForm({
  library,
  onClose,
  onResult,
}: {
  library: Library | null;
  onClose: () => void;
  onResult: Props["onResult"];
}) {
  const t = useTranslations("dashboard");
  const tHome = useTranslations("home");
  const tc = useTranslations("common");
  const queryClient = useQueryClient();
  const editing = !!library;

  const [name, setName] = useState(library?.name ?? "");
  const [type, setType] = useState(library?.type ?? "movie");
  const [folderPaths, setFolderPaths] = useState<string[]>(library?.folderPaths ?? []);
  const [newPath, setNewPath] = useState("");
  const [pickerOpen, setPickerOpen] = useState(false);
  const [scraperEnabled, setScraperEnabled] = useState(library?.scraperEnabled ?? false);
  const [language, setLanguage] = useState(library?.metadataLanguage || "en");
  const [jellyfin, setJellyfin] = useState(library?.jellyfinCompat ?? false);
  const [jellyfinAsk, setJellyfinAsk] = useState<"enable" | "disable" | null>(null);
  const [scraperError, setScraperError] = useState("");
  const [saving, setSaving] = useState(false);

  const { data: scraper } = useQuery<{ configured: boolean }>({
    queryKey: ["scraper-settings"],
    queryFn: () => fetch("/api/settings/scraper").then((r) => r.json()),
    staleTime: 0,
  });
  const tmdbConfigured = scraper ? scraper.configured : null;

  const scrapes = type === "movie" || type === "tvshow";
  // A path typed but not yet added still counts.
  const allPaths = newPath.trim() ? [...folderPaths, newPath.trim()] : folderPaths;
  const canSave = allPaths.length > 0 && !!name.trim();

  const addPath = (p: string) => {
    const v = p.trim();
    if (v) setFolderPaths((prev) => [...prev, v]);
    setNewPath("");
  };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSave || saving) return;
    setSaving(true);
    try {
      const body = {
        name,
        folderPaths: allPaths,
        scraperEnabled,
        jellyfinCompat: jellyfin,
        metadataLanguage: language === "en" ? null : language,
      };
      const res = await fetch(editing ? `/api/libraries/${library.id}` : "/api/libraries", {
        method: editing ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editing ? body : { ...body, type }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        // Keep the dialog open so the user can fix and retry.
        onResult(data.error || (editing ? t("updateLibraryFailed") : t("createLibraryFailed")), false);
        return;
      }
      queryClient.invalidateQueries({ queryKey: ["libraries"] });
      onResult(editing ? t("libraryUpdated") : t("libraryCreated"), true);
      onClose();
    } catch {
      onResult(editing ? t("updateLibraryFailed") : t("createLibraryFailed"), false);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex min-w-0 flex-col gap-5">
      <div className="flex max-h-[min(34rem,calc(100dvh-14rem))] flex-col gap-5 overflow-y-auto px-1 py-1 -mx-1">
        <Field label={tHome("libraryName")}>
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="My Movies" className="h-10" required autoFocus={!editing} />
        </Field>

        {!editing && (
          <Field label={t("libraryTypeLabel")}>
            <Select value={type} onValueChange={setType}>
              <SelectTrigger className="h-10 w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="movie">{t("libraryTypeMovie")}</SelectItem>
                <SelectItem value="tvshow">{t("libraryTypeTv")}</SelectItem>
                <SelectItem value="photo">{t("libraryTypePhoto")}</SelectItem>
                <SelectItem value="music">{t("libraryTypeMusic")}</SelectItem>
              </SelectContent>
            </Select>
          </Field>
        )}

        <div className="flex flex-col gap-1.5">
          <span className="text-[0.84rem] font-medium text-[var(--lq-text-2)]">{tHome("folderPaths")}</span>
          {folderPaths.map((p, idx) => (
            <div key={idx} className="flex min-w-0 items-center gap-1.5">
              <Input
                value={p}
                onChange={(e) => setFolderPaths(folderPaths.map((x, i) => (i === idx ? e.target.value : x)))}
                className="h-10 min-w-0 flex-1 font-mono text-[0.84rem]"
                aria-label={tHome("folderPaths")}
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={tc("delete")}
                disabled={editing && folderPaths.length <= 1}
                onClick={() => setFolderPaths(folderPaths.filter((_, i) => i !== idx))}
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
          ))}
          <div className="flex min-w-0 items-center gap-1.5">
            <Input
              value={newPath}
              onChange={(e) => setNewPath(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && newPath.trim()) {
                  e.preventDefault();
                  addPath(newPath);
                }
              }}
              placeholder="/media/movies"
              className="h-10 min-w-0 flex-1 font-mono text-[0.84rem]"
            />
            <Button type="button" variant="outline" size="icon" aria-label={t("pickFolder")} title={t("pickFolder")} onClick={() => setPickerOpen(true)}>
              <Folder className="h-4 w-4" />
            </Button>
            <Button type="button" variant="outline" disabled={!newPath.trim()} onClick={() => addPath(newPath)}>
              <Plus className="h-4 w-4" />
              {tHome("addFolder")}
            </Button>
          </div>
          {allPaths.length === 0 && <p className="text-[0.8rem] text-destructive">{t("folderPathRequiredHint")}</p>}
        </div>

        {scrapes && (
          <div className="flex flex-col divide-y divide-[var(--lq-hair)]">
            <div className="flex items-center justify-between gap-4 pb-3.5">
              <div className="min-w-0">
                <p className="text-[0.93rem] font-medium">{t("metadataDownloadersMoviesLabel")}</p>
                <p className="mt-0.5 text-[0.84rem] leading-snug text-[var(--lq-text-2)]">TheMovieDb · {t("metadataDownloadersMoviesDesc")}</p>
              </div>
              <Switch
                checked={scraperEnabled}
                aria-label="TheMovieDb"
                onCheckedChange={(checked) => {
                  if (checked && tmdbConfigured === false) {
                    setScraperError(t("scraperApiKeyMissing"));
                    return;
                  }
                  setScraperError("");
                  setScraperEnabled(checked);
                }}
              />
            </div>
            {scraperEnabled && (
              <div className="flex items-center justify-between gap-4 py-3.5">
                <div className="min-w-0">
                  <p className="text-[0.93rem] font-medium">{t("metadataLanguage")}</p>
                  <p className="mt-0.5 text-[0.84rem] leading-snug text-[var(--lq-text-2)]">{t("metadataLanguageHelp")}</p>
                </div>
                <Select value={language} onValueChange={setLanguage}>
                  <SelectTrigger className="h-10 w-44 shrink-0">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {METADATA_LANGUAGES.map((l) => (
                      <SelectItem key={l.value} value={l.value}>
                        {l.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            <div className="flex items-center justify-between gap-4 pt-3.5">
              <div className="min-w-0">
                <p className="text-[0.93rem] font-medium">{tHome("jellyfinCompat")}</p>
                <p className="mt-0.5 text-[0.84rem] leading-snug text-[var(--lq-text-2)]">{tHome("jellyfinCompatHelp")}</p>
              </div>
              <Switch
                checked={jellyfin}
                aria-label={tHome("jellyfinCompat")}
                onCheckedChange={(checked) => {
                  if (checked) setJellyfinAsk("enable");
                  // Turning it off on an existing library changes files on the next scan: ask first.
                  else if (editing) setJellyfinAsk("disable");
                  else setJellyfin(false);
                }}
              />
            </div>
          </div>
        )}

        {scrapes && scraperError && (
          <div className="flex items-start gap-2.5 rounded-[1rem] bg-destructive/10 px-3.5 py-3">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
            <div className="flex-1">
              <p className="text-[0.9rem] text-destructive">{scraperError}</p>
              <Link href="/metadata/scraper" className="mt-1 inline-block text-[0.9rem] font-medium text-primary hover:underline">
                {t("goToScraperSettings")}
              </Link>
            </div>
            <button type="button" aria-label={tc("cancel")} onClick={() => setScraperError("")} className="shrink-0 cursor-pointer text-destructive/60 hover:text-destructive">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>

      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onClose}>
          {tc("cancel")}
        </Button>
        <Button type="submit" disabled={saving || !canSave}>
          {editing ? (saving ? t("saving") : tc("save")) : saving ? t("creatingLibrary") : t("createLibrary")}
        </Button>
      </DialogFooter>

      <FolderPicker open={pickerOpen} onOpenChange={setPickerOpen} onSelect={(p) => addPath(p)} />

      <ConfirmDialog
        open={jellyfinAsk !== null}
        onOpenChange={(o) => {
          if (!o) setJellyfinAsk(null);
        }}
        title={jellyfinAsk === "disable" ? tHome("jellyfinCompatDisableTitle") : tHome("jellyfinCompatDialogTitle")}
        desc={jellyfinAsk === "disable" ? tHome("jellyfinCompatDisableDesc") : tHome("jellyfinCompatDialogDesc")}
        confirmLabel={jellyfinAsk === "disable" ? tc("confirm") : tc("enable")}
        onConfirm={() => {
          setJellyfin(jellyfinAsk === "enable");
          setJellyfinAsk(null);
        }}
      />
    </form>
  );
}
