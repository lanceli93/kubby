"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import {
  Plus,
  RefreshCw,
  Trash2,
  Folder,
  Film,
  Images,
  Music,
  Tv,
  MoreHorizontal,
  Pencil,
  HardDriveDownload,
} from "lucide-react";
import { useAllScans, useScanActions } from "@/providers/scan-provider";
import { resolveImageSrc } from "@/lib/image-utils";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { LiquidPage } from "@/liquid/shell/liquid-page";
import { useSettingsToast } from "@/liquid/settings/kit";
import { formatRelative } from "@/liquid/settings/time";
import { LibraryFormDialog, type Library } from "@/components/library/library-form-dialog";

const TYPE_ICON: Record<string, typeof Film> = { movie: Film, tvshow: Tv, photo: Images, music: Music };

export default function LibrariesPage() {
  const t = useTranslations("dashboard");
  const tHome = useTranslations("home");
  const tc = useTranslations("common");
  const locale = useLocale();
  const queryClient = useQueryClient();
  const router = useRouter();
  const toast = useSettingsToast();

  // null library = add mode.
  const [form, setForm] = useState<{ open: boolean; library: Library | null }>({ open: false, library: null });

  const [deleteTarget, setDeleteTarget] = useState<Library | null>(null);
  const [deleteCleanupOrphans, setDeleteCleanupOrphans] = useState(true);
  const [deleteNfo, setDeleteNfo] = useState(false);

  const { data: libraries = [] } = useQuery<Library[]>({
    queryKey: ["libraries"],
    queryFn: () => fetch("/api/libraries").then((r) => r.json()),
  });

  // The dashboard's "Add library" quick action links here with ?add=1: open the
  // dialog, then clear the param so a refresh doesn't reopen it. Read
  // window.location rather than useSearchParams() so the page needs no Suspense
  // boundary for the production prerender.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("add") === "1") {
      setForm({ open: true, library: null });
      router.replace("/dashboard/libraries");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const scansMap = useAllScans();
  const { startScan } = useScanActions();
  const anyScanning = libraries.some((lib) => scansMap.get(lib.id)?.scanning);
  const scanAll = () => {
    libraries.forEach((lib) => {
      if (!scansMap.get(lib.id)?.scanning) startScan(lib.id);
    });
  };

  const deleteLibrary = useMutation({
    mutationFn: async ({ id, cleanupOrphans, deleteNfo }: { id: string; cleanupOrphans: boolean; deleteNfo: boolean }) => {
      const res = await fetch(`/api/libraries/${id}?cleanupOrphans=${cleanupOrphans}&deleteNfo=${deleteNfo}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || t("deleteLibraryFailed"));
      }
      return res.json().catch(() => ({}));
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["libraries"] });
      toast.show(t("libraryDeleted"), true);
    },
    onError: (error: Error) => {
      toast.show(error.message || t("deleteLibraryFailed"), false);
    },
  });

  const typeLabel = (type: string) =>
    type === "movie"
      ? t("libraryTypeMovie")
      : type === "photo"
        ? t("libraryTypePhoto")
        : type === "music"
          ? t("libraryTypeMusic")
          : type === "tvshow"
            ? t("libraryTypeTv")
            : type;

  // Count with the unit of the library's own domain.
  const countLabel = (lib: Library) =>
    t(
      lib.type === "photo"
        ? "itemCountPhotos"
        : lib.type === "music"
          ? "itemCountTracks"
          : lib.type === "tvshow"
            ? "itemCountEpisodes"
            : "itemCountMovies",
      { count: lib.movieCount ?? 0 },
    );

  const openDelete = (lib: Library) => {
    setDeleteCleanupOrphans(true);
    setDeleteNfo(false);
    setDeleteTarget(lib);
  };

  const renderCard = (lib: Library) => {
    const scan = scansMap.get(lib.id);
    const isScanning = scan?.scanning ?? false;
    const progress = scan?.progress;
    const Icon = TYPE_ICON[lib.type] ?? Folder;
    return (
      <article key={lib.id} className="group flex min-w-0 flex-col gap-3">
        <button
          type="button"
          onClick={() => setForm({ open: true, library: lib })}
          aria-label={`${tHome("editLibrary")}: ${lib.name}`}
          className="relative block aspect-[16/9] w-full cursor-pointer overflow-hidden rounded-[1.1rem] bg-white/[0.05] outline-none transition-[filter] focus-visible:ring-2 focus-visible:ring-ring group-hover:brightness-110"
        >
          {lib.coverImage ? (
            <Image
              src={resolveImageSrc(lib.coverImage)}
              alt=""
              fill
              className="object-cover"
              sizes="(max-width: 640px) 90vw, (max-width: 1280px) 33vw, 22vw"
            />
          ) : (
            <span className="flex h-full w-full items-center justify-center text-[var(--lq-text-3)]">
              <Icon className="h-9 w-9" />
            </span>
          )}
          {isScanning && (
            <span className="absolute inset-x-0 bottom-0 h-1 bg-black/50">
              <span
                className={`block h-full bg-[#aab3ff] ${progress ? "" : "animate-pulse"}`}
                style={{ width: progress ? `${Math.min(100, (progress.current / Math.max(progress.total, 1)) * 100)}%` : "35%" }}
              />
            </span>
          )}
        </button>

        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <p className="truncate text-[1rem] font-semibold leading-snug" title={lib.name}>{lib.name}</p>
            <p className="mt-0.5 line-clamp-2 text-[0.84rem] text-[var(--lq-text-2)]">
              {countLabel(lib)}
              {" · "}
              {isScanning
                ? progress
                  ? tHome("scanProgress", { current: progress.current, total: progress.total })
                  : tHome("scanning")
                : lib.lastScannedAt
                  ? t("lastScanned", { time: formatRelative(lib.lastScannedAt, locale) })
                  : t("neverScanned")}
            </p>
            <p className="mt-0.5 truncate font-mono text-[0.76rem] text-[var(--lq-text-3)]" title={lib.folderPaths.join("\n")}>
              {lib.folderPaths[0]}
              {lib.folderPaths.length > 1 ? `  +${lib.folderPaths.length - 1}` : ""}
            </p>
          </div>
          <Button
            variant="ghost"
            size="icon"
            aria-label={tHome("scanLibrary")}
            title={tHome("scanLibrary")}
            disabled={isScanning}
            onClick={() => startScan(lib.id)}
          >
            <RefreshCw className={`h-4 w-4 ${isScanning ? "animate-spin" : ""}`} />
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" aria-label={t("libraryActions")}>
                <MoreHorizontal className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              <DropdownMenuItem disabled={isScanning} onClick={() => startScan(lib.id)}>
                <HardDriveDownload className="h-4 w-4" />
                {tHome("scanLibrary")}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => setForm({ open: true, library: lib })}>
                <Pencil className="h-4 w-4" />
                {tHome("editLibrary")}
              </DropdownMenuItem>
              <DropdownMenuItem variant="destructive" onClick={() => openDelete(lib)}>
                <Trash2 className="h-4 w-4" />
                {tc("delete")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </article>
    );
  };

  // Fixed-order sections; each is an allowlist for a known domain so a new
  // domain can't silently reuse another section's label.
  const KNOWN_TYPES = ["movie", "tvshow", "photo", "music"];
  const knownTypes = new Set(KNOWN_TYPES);
  // Unknown/future types land in a trailing section: libraries are never dropped.
  const otherLibraries = libraries.filter((lib) => !knownTypes.has(lib.type));
  const otherLabel = new Set(otherLibraries.map((lib) => lib.type)).size === 1 ? otherLibraries[0].type : "Other";

  const sections = [
    ...KNOWN_TYPES.map((type) => ({ key: type, label: typeLabel(type), items: libraries.filter((lib) => lib.type === type) })),
    { key: "other", label: otherLabel, items: otherLibraries },
  ].filter((s) => s.items.length > 0);

  const deleteType = deleteTarget?.type ?? "movie";

  return (
    <LiquidPage
      title={t("mediaLibraries")}
      width="full"
      actions={
        <>
          {libraries.length > 0 && (
            <Button variant="outline" onClick={scanAll} disabled={anyScanning}>
              <RefreshCw className={anyScanning ? "animate-spin" : ""} />
              {t("scanAllLibraries")}
            </Button>
          )}
          <Button onClick={() => setForm({ open: true, library: null })}>
            <Plus />
            {t("addLibrary")}
          </Button>
        </>
      }
    >
      {sections.map((section) => (
        <section key={section.key} className="flex flex-col gap-4">
          <h2 className="flex items-baseline gap-2 text-[1.08rem] font-semibold">
            <span className="capitalize">{section.label}</span>
            <span className="text-[0.88rem] font-normal text-[var(--lq-text-3)]">{section.items.length}</span>
          </h2>
          <div className="grid gap-x-6 gap-y-7 [grid-template-columns:repeat(auto-fill,minmax(min(100%,19rem),1fr))]">
            {section.items.map(renderCard)}
          </div>
        </section>
      ))}

      {libraries.length === 0 && (
        <div className="flex flex-col items-center gap-4 py-24 text-center">
          <p className="text-[var(--lq-text-2)]">{t("noLibraries")}</p>
          <Button onClick={() => setForm({ open: true, library: null })}>
            <Plus />
            {t("addLibrary")}
          </Button>
        </div>
      )}

      <LibraryFormDialog
        open={form.open}
        library={form.library}
        onOpenChange={(open) => setForm((f) => ({ ...f, open }))}
        onResult={toast.show}
      />

      <Dialog open={!!deleteTarget} onOpenChange={(o) => { if (!o) setDeleteTarget(null); }}>
        <DialogContent className="sm:max-w-[26rem]" showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>
              {tHome("deleteLibrary")} &ldquo;{deleteTarget?.name}&rdquo;
            </DialogTitle>
            <DialogDescription>
              {deleteType === "photo"
                ? tHome("confirmDeleteLibraryPhoto")
                : deleteType === "music"
                  ? tHome("confirmDeleteLibraryMusic")
                  : deleteType === "tvshow"
                    ? tHome("confirmDeleteLibraryTv")
                    : tHome("confirmDeleteLibrary")}
            </DialogDescription>
          </DialogHeader>
          {/* Orphan-actor cleanup is a per-domain sweep (movie people vs. tv people); NFO deletion is movie-only. */}
          {(deleteType === "movie" || deleteType === "tvshow") && (
            <div className="flex flex-col gap-2.5">
              <label className="flex cursor-pointer items-center gap-2.5">
                <input
                  type="checkbox"
                  checked={deleteCleanupOrphans}
                  onChange={(e) => setDeleteCleanupOrphans(e.target.checked)}
                  className="h-4 w-4 rounded accent-primary"
                />
                <span className="text-[0.9rem] text-[var(--lq-text-2)]">
                  {deleteType === "tvshow" ? tHome("cleanupOrphanPeopleTv") : tHome("cleanupOrphanPeople")}
                </span>
              </label>
              {deleteType === "movie" && (
                <label className="flex cursor-pointer items-center gap-2.5">
                  <input
                    type="checkbox"
                    checked={deleteNfo}
                    onChange={(e) => setDeleteNfo(e.target.checked)}
                    className="h-4 w-4 rounded accent-primary"
                  />
                  <span className="text-[0.9rem] text-[var(--lq-text-2)]">{tHome("deleteNfoFiles")}</span>
                </label>
              )}
            </div>
          )}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setDeleteTarget(null)}>
              {tc("cancel")}
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => {
                if (deleteTarget) {
                  // cleanupOrphans only exists for movie/tvshow; never send it for photo/music.
                  const isMovie = deleteType === "movie";
                  const hasOrphanSweep = isMovie || deleteType === "tvshow";
                  deleteLibrary.mutate({
                    id: deleteTarget.id,
                    cleanupOrphans: hasOrphanSweep && deleteCleanupOrphans,
                    deleteNfo: isMovie && deleteNfo,
                  });
                }
                setDeleteTarget(null);
              }}
            >
              {tc("delete")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {toast.node}
    </LiquidPage>
  );
}
