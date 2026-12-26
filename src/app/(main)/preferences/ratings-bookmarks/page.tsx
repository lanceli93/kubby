"use client";

import { useState, useEffect, useRef } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { X, Upload, Trash2, ChevronUp, ChevronDown, Pencil, Plus, Minus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { LiquidPage, LiquidSection } from "@/liquid/shell/liquid-page";
import { ConfirmDialog, Field, ResetButton, Row, SaveRow, useSettingsToast } from "@/liquid/settings/kit";
import { useTranslations } from "next-intl";
import { BUILTIN_BOOKMARK_ICONS } from "@/lib/bookmark-icons";
import { resolveImageSrc } from "@/lib/image-utils";
import { useCurrentDomain } from "@/hooks/use-current-domain";
import type { UserPreferences } from "@/hooks/use-user-preferences";

interface CustomIcon {
  id: string;
  label: string;
  imagePath: string;
  dotColor?: string;
}

// The three rating-dimension sets share one set of add/edit/delete helpers.
type DimType = "movie" | "person" | "tvshow";

const DOT_COLOR_OPTIONS = [
  { value: "#ffffff", label: "White" },
  { value: "#60a5fa", label: "Blue" },
  { value: "#facc15", label: "Yellow" },
  { value: "#f97316", label: "Orange" },
  { value: "#f87171", label: "Red" },
  { value: "#34d399", label: "Green" },
  { value: "#a78bfa", label: "Violet" },
  { value: "#c084fc", label: "Purple" },
];

export default function PersonalMetadataPage() {
  const t = useTranslations("personalMetadata");
  const tCommon = useTranslations("common");
  const queryClient = useQueryClient();
  const domain = useCurrentDomain();

  const { data: prefs } = useQuery<UserPreferences>({
    queryKey: ["userPreferences"],
    queryFn: () =>
      fetch("/api/settings/personal-metadata").then((r) => r.json()),
  });

  const { data: customIcons = [] } = useQuery<CustomIcon[]>({
    queryKey: ["bookmark-icons"],
    queryFn: () => fetch("/api/settings/bookmark-icons").then((r) => r.json()),
  });

  const [movieDims, setMovieDims] = useState<string[]>([]);
  const [personDims, setPersonDims] = useState<string[]>([]);
  const [tvShowDims, setTvShowDims] = useState<string[]>([]);
  const [disabledIcons, setDisabledIcons] = useState<Set<string>>(new Set());
  const [subtleMarkers, setSubtleMarkers] = useState(false);
  const [qbIconType, setQbIconType] = useState("bookmark");
  const [qbTags, setQbTags] = useState<string[]>([]);
  const [qbNote, setQbNote] = useState("");
  const [qbTagInput, setQbTagInput] = useState("");
  const [movieInput, setMovieInput] = useState("");
  const [personInput, setPersonInput] = useState("");
  const [tvShowInput, setTvShowInput] = useState("");
  const [saving, setSaving] = useState(false);
  const toast = useSettingsToast();

  // Dimension management state
  const [movieRenames, setMovieRenames] = useState<Record<string, string>>({});
  const [personRenames, setPersonRenames] = useState<Record<string, string>>({});
  const [tvShowRenames, setTvShowRenames] = useState<Record<string, string>>({});
  const [editingDim, setEditingDim] = useState<{ type: DimType; index: number } | null>(null);
  const [editValue, setEditValue] = useState("");
  const editInputRef = useRef<HTMLInputElement>(null);
  const [deletingDim, setDeletingDim] = useState<{ type: DimType; index: number; name: string; count: number | null } | null>(null);
  const [movieWeights, setMovieWeights] = useState<Record<string, number>>({});
  const [personWeights, setPersonWeights] = useState<Record<string, number>>({});
  const [tvShowWeights, setTvShowWeights] = useState<Record<string, number>>({});

  // Custom icon upload state
  const [iconLabel, setIconLabel] = useState("");
  const [iconFile, setIconFile] = useState<File | null>(null);
  const [iconDotColor, setIconDotColor] = useState("#ffffff");
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Custom icon delete confirmation — mirrors startDelete/deletingDim above.
  const [deletingIcon, setDeletingIcon] = useState<{ id: string; label: string; count: number | null } | null>(null);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);

  const showToast = toast.show;

  useEffect(() => {
    if (prefs) {
      setMovieDims(prefs.movieRatingDimensions || []);
      setPersonDims(prefs.personRatingDimensions || []);
      setTvShowDims(prefs.tvShowRatingDimensions || []);
      setDisabledIcons(new Set(prefs.disabledBookmarkIcons || []));
      setSubtleMarkers(prefs.subtleBookmarkMarkers ?? false);
      const tpl = prefs.quickBookmarkTemplate;
      setQbIconType(tpl?.iconType || "bookmark");
      setQbTags(tpl?.tags || []);
      setQbNote(tpl?.note || "");
      setMovieWeights(prefs.movieDimensionWeights || {});
      setPersonWeights(prefs.personDimensionWeights || {});
      setTvShowWeights(prefs.tvShowDimensionWeights || {});
    }
  }, [prefs]);

  const MAX_DIM_LENGTH = 20;

  // Per-type accessors keep the add/edit/delete logic identical across the
  // three dimension sets. Read current state each call so we never close over
  // stale values.
  const dimsFor = (type: DimType) => (type === "movie" ? movieDims : type === "tvshow" ? tvShowDims : personDims);
  const setDimsFor = (type: DimType) => (type === "movie" ? setMovieDims : type === "tvshow" ? setTvShowDims : setPersonDims);
  const inputFor = (type: DimType) => (type === "movie" ? movieInput : type === "tvshow" ? tvShowInput : personInput);
  const setInputFor = (type: DimType) => (type === "movie" ? setMovieInput : type === "tvshow" ? setTvShowInput : setPersonInput);
  const setWeightsFor = (type: DimType) => (type === "movie" ? setMovieWeights : type === "tvshow" ? setTvShowWeights : setPersonWeights);
  const setRenamesFor = (type: DimType) => (type === "movie" ? setMovieRenames : type === "tvshow" ? setTvShowRenames : setPersonRenames);
  const renamesFor = (type: DimType) => (type === "movie" ? movieRenames : type === "tvshow" ? tvShowRenames : personRenames);

  const handleAddDim = (type: DimType) => {
    const input = inputFor(type);
    const dims = dimsFor(type);
    const setDims = setDimsFor(type);
    const setInput = setInputFor(type);
    if (!input.trim() || dims.length >= 10) return;
    const trimmed = input.trim().slice(0, MAX_DIM_LENGTH);
    if (!dims.includes(trimmed)) {
      setDims((d) => [...d, trimmed]);
    }
    setInput("");
  };

  const handleMoveDim = (type: DimType, index: number, direction: -1 | 1) => {
    const setDims = setDimsFor(type);
    setDims((prev) => {
      const next = [...prev];
      const target = index + direction;
      if (target < 0 || target >= next.length) return prev;
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  };

  const startEdit = (type: DimType, index: number) => {
    const dims = dimsFor(type);
    setEditingDim({ type, index });
    setEditValue(dims[index]);
    setTimeout(() => editInputRef.current?.focus(), 0);
  };

  const commitEdit = () => {
    if (!editingDim) return;
    const { type, index } = editingDim;
    const dims = dimsFor(type);
    const setDims = setDimsFor(type);
    const setRenames = setRenamesFor(type);
    const trimmed = editValue.trim().slice(0, MAX_DIM_LENGTH);
    const oldName = dims[index];
    if (trimmed && trimmed !== oldName && !dims.includes(trimmed)) {
      setDims((prev) => prev.map((d, i) => (i === index ? trimmed : d)));
      // Rename weight key
      const setWeights = setWeightsFor(type);
      setWeights((prev) => {
        if (!(oldName in prev)) return prev;
        const updated = { ...prev, [trimmed]: prev[oldName] };
        delete updated[oldName];
        return updated;
      });
      // Track rename: find original name (may have been renamed before)
      setRenames((prev) => {
        const updated = { ...prev };
        const originalKey = Object.entries(updated).find(([, v]) => v === oldName)?.[0];
        if (originalKey) {
          updated[originalKey] = trimmed;
        } else {
          updated[oldName] = trimmed;
        }
        return updated;
      });
    }
    setEditingDim(null);
    setEditValue("");
  };

  const startDelete = async (type: DimType, index: number) => {
    const dims = dimsFor(type);
    const name = dims[index];
    // If this dimension was renamed (unsaved), query by the original name in DB
    const renameMap = renamesFor(type);
    const originalName = Object.entries(renameMap).find(([, v]) => v === name)?.[0] ?? name;
    setDeletingDim({ type, index, name, count: null });
    try {
      const res = await fetch(`/api/settings/dimension-usage?type=${type}&name=${encodeURIComponent(originalName)}`);
      const data = await res.json();
      setDeletingDim((prev) => prev ? { ...prev, count: data.count ?? 0 } : null);
    } catch {
      setDeletingDim((prev) => prev ? { ...prev, count: 0 } : null);
    }
  };

  const confirmDelete = () => {
    if (!deletingDim) return;
    const { type, index } = deletingDim;
    const dims = dimsFor(type);
    const setDims = setDimsFor(type);
    const setWeights = setWeightsFor(type);
    const name = dims[index];
    setDims((prev) => prev.filter((_, i) => i !== index));
    setWeights((prev) => {
      if (!(name in prev)) return prev;
      const updated = { ...prev };
      delete updated[name];
      return updated;
    });
    setDeletingDim(null);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const hasRenames = Object.keys(movieRenames).length > 0 || Object.keys(personRenames).length > 0 || Object.keys(tvShowRenames).length > 0;
      const res = await fetch("/api/settings/personal-metadata", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          movieRatingDimensions: movieDims,
          personRatingDimensions: personDims,
          tvShowRatingDimensions: tvShowDims,
          movieDimensionWeights: movieWeights,
          personDimensionWeights: personWeights,
          tvShowDimensionWeights: tvShowWeights,
          disabledBookmarkIcons: Array.from(disabledIcons),
          subtleBookmarkMarkers: subtleMarkers,
          quickBookmarkTemplate: (qbIconType !== "bookmark" || qbTags.length > 0 || qbNote)
            ? { iconType: qbIconType, tags: qbTags, note: qbNote || undefined }
            : null,
          ...(hasRenames && {
            renamedDimensions: {
              ...(Object.keys(movieRenames).length > 0 && { movie: movieRenames }),
              ...(Object.keys(personRenames).length > 0 && { person: personRenames }),
              ...(Object.keys(tvShowRenames).length > 0 && { tvshow: tvShowRenames }),
            },
          }),
        }),
      });
      if (res.ok) {
        showToast(t("saved"), true);
        setMovieRenames({});
        setPersonRenames({});
        setTvShowRenames({});
        queryClient.invalidateQueries({ queryKey: ["userPreferences"] });
      } else {
        showToast(t("failedToSave"), false);
      }
    } catch {
      showToast(t("failedToSave"), false);
    } finally {
      setSaving(false);
    }
  };

  const uploadIcon = useMutation({
    mutationFn: async ({ label, file, dotColor }: { label: string; file: File; dotColor: string }) => {
      const formData = new FormData();
      formData.append("label", label);
      formData.append("file", file);
      formData.append("dotColor", dotColor);
      const res = await fetch("/api/settings/bookmark-icons", {
        method: "POST",
        body: formData,
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Upload failed");
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["bookmark-icons"] });
      setIconLabel("");
      setIconFile(null);
      setIconDotColor("#ffffff");
      if (fileInputRef.current) fileInputRef.current.value = "";
      showToast(t("iconUploaded"), true);
    },
    onError: (err: Error) => {
      showToast(err.message, false);
    },
  });

  const updateIconColor = useMutation({
    mutationFn: async ({ iconId, dotColor }: { iconId: string; dotColor: string }) => {
      const icon = customIcons.find((c) => c.id === iconId);
      const res = await fetch(`/api/settings/bookmark-icons/${iconId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label: icon?.label || "", dotColor }),
      });
      if (!res.ok) throw new Error("Update failed");
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["bookmark-icons"] });
    },
    onError: () => {
      showToast(t("failedToSave"), false);
    },
  });

  const deleteIcon = useMutation({
    mutationFn: async (iconId: string) => {
      const res = await fetch(`/api/settings/bookmark-icons/${iconId}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Delete failed");
      return iconId;
    },
    onSuccess: (iconId) => {
      queryClient.invalidateQueries({ queryKey: ["bookmark-icons"] });
      // The server already reset the saved quickBookmarkTemplate.iconType if it
      // pointed at this icon — keep the unsaved local draft in sync too, or a
      // follow-up Save would write the deleted icon id straight back.
      setQbIconType((prev) => (prev === iconId ? "bookmark" : prev));
      setDisabledIcons((prev) => {
        if (!prev.has(iconId)) return prev;
        const next = new Set(prev);
        next.delete(iconId);
        return next;
      });
      showToast(t("iconDeleted"), true);
    },
    onError: () => {
      showToast(t("failedToSave"), false);
    },
  });

  // Opens the delete-confirm dialog and fetches a cheap usage count, mirroring
  // startDelete/deletingDim for rating dimensions above.
  const startDeleteIcon = async (iconId: string, label: string) => {
    setDeletingIcon({ id: iconId, label, count: null });
    try {
      const res = await fetch(`/api/settings/bookmark-icons/${iconId}`);
      const data = await res.json();
      setDeletingIcon((prev) => (prev ? { ...prev, count: data.count ?? 0 } : null));
    } catch {
      setDeletingIcon((prev) => (prev ? { ...prev, count: 0 } : null));
    }
  };

  const confirmDeleteIcon = () => {
    if (!deletingIcon) return;
    deleteIcon.mutate(deletingIcon.id);
    setDeletingIcon(null);
  };

  // Reset to defaults — scoped to toggles/config: dimension weights, disabled
  // icons, subtle markers, and the quick-bookmark template. Custom rating
  // dimensions and custom icons are left alone (never deleted here).
  const handleResetDefaults = async () => {
    setResetConfirmOpen(false);
    setSaving(true);
    try {
      const res = await fetch("/api/settings/personal-metadata", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          movieDimensionWeights: {},
          personDimensionWeights: {},
          tvShowDimensionWeights: {},
          disabledBookmarkIcons: [],
          subtleBookmarkMarkers: false,
          quickBookmarkTemplate: null,
        }),
      });
      if (res.ok) {
        setMovieWeights({});
        setPersonWeights({});
        setTvShowWeights({});
        setDisabledIcons(new Set());
        setSubtleMarkers(false);
        setQbIconType("bookmark");
        setQbTags([]);
        setQbNote("");
        showToast(t("saved"), true);
        queryClient.invalidateQueries({ queryKey: ["userPreferences"] });
      } else {
        showToast(t("failedToSave"), false);
      }
    } catch {
      showToast(t("failedToSave"), false);
    } finally {
      setSaving(false);
    }
  };

  const renderDims = (type: DimType, title: string, desc: string) => {
    const dims = dimsFor(type);
    const weights = type === "movie" ? movieWeights : type === "tvshow" ? tvShowWeights : personWeights;
    const setWeights = setWeightsFor(type);
    const input = inputFor(type);
    const setInput = setInputFor(type);
    const nudge = (dim: string, delta: number) =>
      setWeights((prev) => ({
        ...prev,
        [dim]: Math.round(Math.min(3, Math.max(0.1, (prev[dim] ?? 1) + delta)) * 10) / 10,
      }));
    return (
      <LiquidSection title={title} description={desc}>
        {dims.length > 0 && (
          <div className="flex flex-col gap-1">
            <div className="hidden items-center gap-2 px-3 pb-1 text-[0.78rem] text-[var(--lq-text-3)] sm:flex">
              <span className="w-5" />
              <span className="flex-1">{t("dimName")}</span>
              <span className="ml-auto w-[6.2rem] text-center sm:ml-0">{t("dimWeight")}</span>
              <span className="hidden w-[7.4rem] sm:block" />
            </div>
            {dims.map((dim, i) => {
              const w = weights[dim] ?? 1;
              const editing = editingDim?.type === type && editingDim.index === i;
              return (
                <div
                  key={`${type}-${i}`}
                  className="group flex flex-wrap items-center gap-x-2 gap-y-1 rounded-[0.8rem] bg-white/[0.04] px-3 py-1.5 transition-colors hover:bg-white/[0.07] sm:flex-nowrap"
                >
                  <span className="w-5 text-center text-[0.78rem] tabular-nums text-[var(--lq-text-3)]">{i + 1}</span>
                  {editing ? (
                    <input
                      ref={editInputRef}
                      value={editValue}
                      onChange={(e) => setEditValue(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") commitEdit();
                        if (e.key === "Escape") { setEditingDim(null); setEditValue(""); }
                      }}
                      onBlur={commitEdit}
                      maxLength={MAX_DIM_LENGTH}
                      className="h-8 min-w-0 flex-1 basis-[calc(100%-2rem)] rounded-[0.6rem] bg-white/[0.08] sm:basis-auto px-2.5 text-[0.93rem] text-foreground outline-none ring-1 ring-white/25 focus:ring-white/50"
                    />
                  ) : (
                    <span className="min-w-0 flex-1 basis-[calc(100%-2rem)] truncate text-[0.93rem] text-foreground sm:basis-auto" title={dim}>{dim}</span>
                  )}
                  <div className="ml-7 flex w-[6.2rem] items-center justify-center gap-0.5 rounded-full bg-white/[0.06] px-1 py-0.5 sm:ml-0">
                    <button
                      type="button"
                      onClick={() => nudge(dim, -0.1)}
                      disabled={w <= 0.1}
                      aria-label="-"
                      className="grid h-6 w-6 cursor-pointer place-items-center rounded-full text-[var(--lq-text-2)] transition-colors hover:bg-white/10 hover:text-foreground disabled:opacity-25"
                    >
                      <Minus className="h-3 w-3" />
                    </button>
                    <span className={`min-w-[2rem] text-center text-[0.8rem] tabular-nums ${w !== 1 ? "font-semibold text-foreground" : "text-[var(--lq-text-2)]"}`}>
                      x{w.toFixed(1)}
                    </span>
                    <button
                      type="button"
                      onClick={() => nudge(dim, 0.1)}
                      disabled={w >= 3}
                      aria-label="+"
                      className="grid h-6 w-6 cursor-pointer place-items-center rounded-full text-[var(--lq-text-2)] transition-colors hover:bg-white/10 hover:text-foreground disabled:opacity-25"
                    >
                      <Plus className="h-3 w-3" />
                    </button>
                  </div>
                  <div className="ml-auto flex items-center sm:ml-0">
                    <IconBtn label="Move up" disabled={i === 0} onClick={() => handleMoveDim(type, i, -1)}>
                      <ChevronUp className="h-4 w-4" />
                    </IconBtn>
                    <IconBtn label="Move down" disabled={i === dims.length - 1} onClick={() => handleMoveDim(type, i, 1)}>
                      <ChevronDown className="h-4 w-4" />
                    </IconBtn>
                    <IconBtn label="Rename" onClick={() => startEdit(type, i)}>
                      <Pencil className="h-3.5 w-3.5" />
                    </IconBtn>
                    <IconBtn label="Delete" danger onClick={() => startDelete(type, i)}>
                      <Trash2 className="h-3.5 w-3.5" />
                    </IconBtn>
                  </div>
                </div>
              );
            })}
          </div>
        )}
        <div className="flex gap-2">
          <Input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); handleAddDim(type); } }}
            placeholder={t("addDimensionPlaceholder")}
            maxLength={MAX_DIM_LENGTH}
            disabled={dims.length >= 10}
            className="h-10 flex-1"
          />
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label="Add"
            onClick={() => handleAddDim(type)}
            disabled={dims.length >= 10 || !input.trim()}
          >
            <Plus className="h-4 w-4" />
          </Button>
        </div>
        {dims.length >= 10 && <p className="text-[0.84rem] text-[var(--lq-text-2)]">{t("maxDimensions")}</p>}
      </LiquidSection>
    );
  };

  const toggleIcon = (id: string) =>
    setDisabledIcons((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const MarkerSample = ({ subtle }: { subtle: boolean }) => (
    <div className="relative flex h-11 w-full items-end justify-center rounded-[0.8rem] bg-white/[0.05]">
      {[
        { left: "33%", bi: BUILTIN_BOOKMARK_ICONS[0] },
        { left: "66%", bi: BUILTIN_BOOKMARK_ICONS[2] },
      ].map(({ left, bi }) => {
        const Icon = bi.icon;
        return (
          <div key={left} className={`absolute bottom-1.5 flex -translate-x-1/2 flex-col items-center ${subtle ? "opacity-40" : ""}`} style={{ left }}>
            <Icon className="h-4 w-4" style={{ color: subtle ? "#fff" : bi.hexColor }} />
            <div className="mt-0.5 h-1.5 w-1.5 rounded-full" style={{ backgroundColor: subtle ? "#fff" : bi.hexColor }} />
          </div>
        );
      })}
      <div className="absolute bottom-0 h-[0.1875rem] w-full rounded-full bg-white/30" />
    </div>
  );

  const chip = (selected: boolean, disabled = false) =>
    `flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-[0.84rem] transition-colors ${
      selected
        ? "bg-white/[0.18] font-medium text-white"
        : disabled
          ? "bg-white/[0.04] text-[var(--lq-text-3)] line-through opacity-60 hover:opacity-90"
          : "bg-white/[0.07] text-[var(--lq-text-2)] hover:bg-white/[0.11] hover:text-foreground"
    }`;

  const deleteDimText = deletingDim
    ? deletingDim.count === null
      ? t("deleteDimensionLoading")
      : deletingDim.count > 0
        ? t("deleteDimensionConfirm", { name: deletingDim.name, count: deletingDim.count, type: deletingDim.type === "movie" ? t("movies") : deletingDim.type === "tvshow" ? t("tvShows") : t("people") })
        : t("deleteDimensionNoData", { name: deletingDim.name })
    : "";
  const deleteIconText = deletingIcon
    ? deletingIcon.count === null
      ? t("deleteDimensionLoading")
      : deletingIcon.count > 0
        ? t("deleteIconConfirm", { label: deletingIcon.label, count: deletingIcon.count })
        : t("deleteIconNoData", { label: deletingIcon.label })
    : "";

  return (
    <LiquidPage title={t("title")} width="text" actions={<ResetButton onClick={() => setResetConfirmOpen(true)} />}>
      {domain !== "tv" && (
        <>
          {renderDims("movie", t("movieRatingDimensions"), t("movieRatingDimensionsDesc"))}
          {renderDims("person", t("personRatingDimensions"), t("personRatingDimensionsDesc"))}
        </>
      )}
      {domain === "tv" && renderDims("tvshow", t("tvShowRatingDimensions"), t("tvShowRatingDimensionsDesc"))}

      <LiquidSection title={t("bookmarkIcons")} description={t("iconEnabledHint")}>
        <div className="flex flex-col gap-2.5">
          <p className="text-[0.8rem] text-[var(--lq-text-3)]">{t("builtinIcons")}</p>
          <div className="flex flex-wrap gap-2">
            {BUILTIN_BOOKMARK_ICONS.map((bi) => {
              const Icon = bi.icon;
              const isDisabled = disabledIcons.has(bi.id);
              return (
                <button key={bi.id} type="button" aria-pressed={!isDisabled} onClick={() => toggleIcon(bi.id)} className={chip(false, isDisabled)}>
                  <Icon className={`h-4 w-4 ${isDisabled ? "" : bi.color}`} />
                  {t(`builtinIcon_${bi.id}`)}
                </button>
              );
            })}
          </div>
        </div>

        {customIcons.length > 0 && (
          <div className="flex flex-col gap-2.5">
            <p className="text-[0.8rem] text-[var(--lq-text-3)]">{t("customIcons")}</p>
            <div className="flex flex-wrap gap-2">
              {customIcons.map((ci) => {
                const isDisabled = disabledIcons.has(ci.id);
                return (
                  <div key={ci.id} className={`group/icon flex items-center gap-2 rounded-full py-1.5 pl-3 pr-2.5 text-[0.84rem] transition-colors ${isDisabled ? "bg-white/[0.04] text-[var(--lq-text-3)] line-through opacity-60" : "bg-white/[0.07] text-[var(--lq-text-2)] hover:bg-white/[0.11]"}`}>
                    <button type="button" aria-pressed={!isDisabled} onClick={() => toggleIcon(ci.id)} className="flex cursor-pointer items-center gap-1.5">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={resolveImageSrc(ci.imagePath)} alt="" className="h-4 w-4 object-contain" />
                      {ci.label}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const idx = DOT_COLOR_OPTIONS.findIndex((o) => o.value === (ci.dotColor || "#ffffff"));
                        const next = DOT_COLOR_OPTIONS[(idx + 1) % DOT_COLOR_OPTIONS.length];
                        updateIconColor.mutate({ iconId: ci.id, dotColor: next.value });
                      }}
                      className="h-3.5 w-3.5 cursor-pointer rounded-full ring-1 ring-white/25 transition-shadow hover:ring-white/60"
                      style={{ backgroundColor: ci.dotColor || "#ffffff" }}
                      title={t("dotColor")}
                    />
                    <button
                      type="button"
                      onClick={() => startDeleteIcon(ci.id, ci.label)}
                      className="cursor-pointer text-[var(--lq-text-3)] transition-colors hover:text-red-400"
                      title="Delete"
                      aria-label="Delete"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {customIcons.length < 20 && (
          <div className="flex flex-col gap-3.5">
            <div className="flex flex-wrap items-end gap-3">
              <Field label={t("iconLabel")} className="min-w-[10rem] flex-1">
                <Input
                  value={iconLabel}
                  onChange={(e) => setIconLabel(e.target.value)}
                  placeholder={t("iconLabelPlaceholder")}
                  maxLength={20}
                  className="h-10"
                />
              </Field>
              <input
                ref={fileInputRef}
                type="file"
                accept=".png,.webp"
                onChange={(e) => {
                  const file = e.target.files?.[0] || null;
                  setIconFile(file);
                  if (file && !iconLabel.trim()) setIconLabel(file.name.replace(/\.[^.]+$/, ""));
                }}
                className="h-10 min-w-0 flex-1 basis-[12rem] self-end py-2 text-[0.8rem] text-[var(--lq-text-2)] file:mr-2 file:h-6 file:cursor-pointer file:rounded-full file:border-0 file:bg-white/10 file:px-3 file:text-[0.8rem] file:text-foreground"
              />
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  if (iconLabel.trim() && iconFile) {
                    uploadIcon.mutate({ label: iconLabel.trim(), file: iconFile, dotColor: iconDotColor });
                  }
                }}
                disabled={!iconLabel.trim() || !iconFile || uploadIcon.isPending}
              >
                <Upload className="h-3.5 w-3.5" />
                {t("uploadIcon")}
              </Button>
            </div>
            <div className="flex items-center gap-2">
              <span className="mr-1 text-[0.84rem] text-[var(--lq-text-2)]">{t("dotColor")}</span>
              {DOT_COLOR_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  aria-label={opt.label}
                  aria-pressed={iconDotColor === opt.value}
                  onClick={() => setIconDotColor(opt.value)}
                  className={`h-5 w-5 cursor-pointer rounded-full transition-shadow ${
                    iconDotColor === opt.value ? "ring-2 ring-white/80 ring-offset-2 ring-offset-[#14141b]" : "hover:ring-1 hover:ring-white/40"
                  }`}
                  style={{ backgroundColor: opt.value }}
                  title={opt.label}
                />
              ))}
            </div>
          </div>
        )}
        <p className="text-[0.8rem] text-[var(--lq-text-3)]">
          {t("iconFormatHint")} · {t("maxCustomIcons", { max: 20 })}
        </p>

        <div className="flex flex-col gap-3 border-t border-[var(--lq-hair)] pt-4">
          <Row title={t("subtleMarkers")} desc={t("subtleMarkersDesc")} className="!py-0">
            <Switch checked={subtleMarkers} onCheckedChange={setSubtleMarkers} aria-label={t("subtleMarkers")} />
          </Row>
          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5">
              <span className="text-center text-[0.78rem] text-[var(--lq-text-3)]">{t("subtleMarkersOff")}</span>
              <MarkerSample subtle={false} />
            </div>
            <div className="flex flex-col gap-1.5">
              <span className="text-center text-[0.78rem] text-[var(--lq-text-3)]">{t("subtleMarkersOn")}</span>
              <MarkerSample subtle />
            </div>
          </div>
        </div>
      </LiquidSection>

      <LiquidSection title={t("quickBookmarkTemplate")} description={t("quickBookmarkTemplateDesc")}>
        <Field label={t("templateType")}>
          <div className="flex max-h-[10rem] flex-wrap gap-2 overflow-y-auto p-0.5">
            {BUILTIN_BOOKMARK_ICONS.filter((bi) => !disabledIcons.has(bi.id)).map((bi) => {
              const BiIcon = bi.icon;
              return (
                <button key={bi.id} type="button" aria-pressed={qbIconType === bi.id} onClick={() => setQbIconType(bi.id)} className={chip(qbIconType === bi.id)}>
                  <BiIcon className={`h-3.5 w-3.5 ${qbIconType === bi.id ? "" : bi.color}`} />
                  {t(`builtinIcon_${bi.id}`)}
                </button>
              );
            })}
            {customIcons.filter((ci) => !disabledIcons.has(ci.id)).map((ci) => (
              <button key={ci.id} type="button" aria-pressed={qbIconType === ci.id} onClick={() => setQbIconType(ci.id)} className={chip(qbIconType === ci.id)}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={resolveImageSrc(ci.imagePath)} alt="" className="h-3.5 w-3.5 object-contain" />
                {ci.label}
              </button>
            ))}
          </div>
        </Field>

        <Field label={t("templateTags")}>
          {qbTags.length > 0 && (
            <div className="mb-1 flex flex-wrap gap-1.5">
              {qbTags.map((tag) => (
                <span key={tag} className="flex items-center gap-1 rounded-full bg-white/[0.12] py-1 pl-3 pr-2 text-[0.84rem] text-foreground">
                  {tag}
                  <button
                    type="button"
                    aria-label="Remove"
                    onClick={() => setQbTags(qbTags.filter((t2) => t2 !== tag))}
                    className="grid h-5 w-5 cursor-pointer place-items-center rounded-full text-[var(--lq-text-2)] hover:bg-white/10 hover:text-foreground"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          )}
          <Input
            type="text"
            value={qbTagInput}
            onChange={(e) => setQbTagInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && qbTagInput.trim()) {
                e.preventDefault();
                if (!qbTags.includes(qbTagInput.trim())) setQbTags([...qbTags, qbTagInput.trim()]);
                setQbTagInput("");
              }
            }}
            placeholder={t("addDimensionPlaceholder")}
            className="h-10"
          />
        </Field>

        <Field label={t("templateNote")}>
          <Textarea
            value={qbNote}
            onChange={(e) => setQbNote(e.target.value)}
            placeholder={t("templateNotePlaceholder")}
            rows={2}
            className="resize-none"
          />
        </Field>
      </LiquidSection>

      <SaveRow>
        <Button type="button" onClick={handleSave} disabled={saving}>
          {saving ? tCommon("loading") : tCommon("save")}
        </Button>
      </SaveRow>

      {toast.node}

      <ConfirmDialog
        open={!!deletingDim}
        onOpenChange={(o) => { if (!o) setDeletingDim(null); }}
        title={t("deleteDimensionTitle")}
        desc={deleteDimText}
        onConfirm={confirmDelete}
        confirmLabel={tCommon("delete")}
        confirmDisabled={deletingDim?.count === null}
        destructive
      />
      <ConfirmDialog
        open={!!deletingIcon}
        onOpenChange={(o) => { if (!o) setDeletingIcon(null); }}
        title={t("deleteIconTitle")}
        desc={deleteIconText}
        onConfirm={confirmDeleteIcon}
        confirmLabel={tCommon("delete")}
        confirmDisabled={deletingIcon?.count === null}
        destructive
      />
      <ConfirmDialog
        open={resetConfirmOpen}
        onOpenChange={setResetConfirmOpen}
        title={t("resetDefaultsTitle")}
        desc={t("resetDefaultsDesc")}
        onConfirm={handleResetDefaults}
      />
    </LiquidPage>
  );
}

function IconBtn({
  label,
  onClick,
  disabled,
  danger,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className={`grid h-7 w-7 cursor-pointer place-items-center rounded-full text-[var(--lq-text-3)] transition-colors disabled:cursor-default disabled:opacity-25 ${
        danger ? "hover:bg-red-500/20 hover:text-red-400" : "hover:bg-white/10 hover:text-foreground"
      }`}
    >
      {children}
    </button>
  );
}
