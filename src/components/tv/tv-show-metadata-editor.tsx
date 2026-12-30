"use client";

import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useFormatter, useTranslations } from "next-intl";
import { fetchOk } from "@/components/shared/use-error-toast";
import { useUserPreferences } from "@/hooks/use-user-preferences";
import { ArtSlot, useArtwork } from "@/liquid/meta/artwork";
import { CastEditor, castKey, type CastRow, type CastType } from "@/liquid/meta/cast-editor";
import { useDraft } from "@/liquid/meta/draft";
import { EditorShell, type SaveState } from "@/liquid/meta/editor-shell";
import { AreaField, ChipField, TextField } from "@/liquid/meta/fields";
import { ART_WIDTH, dbDate, getRecord } from "@/liquid/meta/prefetch";
import { Personal } from "@/liquid/meta/personal";
import { pickDims, weightedRating, type RatingDraft } from "@/liquid/meta/rating";

interface TvShowMetadataEditorProps {
  showId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

interface ShowData {
  id: string;
  title: string;
  originalTitle?: string | null;
  sortName?: string | null;
  overview?: string | null;
  tagline?: string | null;
  year?: number | null;
  premiereDate?: string | null;
  communityRating?: number | null;
  officialRating?: string | null;
  /** One code or name; the API hands it out in a list and takes it back plain. */
  country?: string[];
  genres?: string[];
  studios?: string[];
  tags?: string[];
  posterPath?: string | null;
  posterBlur?: string | null;
  fanartPath?: string | null;
  tmdbId?: string | null;
  imdbId?: string | null;
  folderPath?: string;
  seasonCount?: number | null;
  episodeCount?: number | null;
  dateAdded?: string | null;
  cast?: { id: string; photoPath?: string | null }[];
  allPeople?: { id: string; name: string; type: string; role?: string | null }[];
  userData?: { personalRating?: number | null; dimensionRatings?: Record<string, number> | null } | null;
}

const TEXT = ["title", "originalTitle", "sortName", "overview", "tagline", "year", "premiereDate", "communityRating", "officialRating", "country", "tmdbId", "imdbId"] as const;
type Text = (typeof TEXT)[number];
const NUMERIC = new Set<string>(["year", "communityRating"]);
const LISTS = ["genres", "studios", "tags"] as const;

type Form = Record<Text, string> & Record<(typeof LISTS)[number], string[]> & { cast: CastRow[]; rating: RatingDraft };

const EMPTY: Form = {
  ...(Object.fromEntries(TEXT.map((k) => [k, ""])) as Record<Text, string>),
  genres: [], studios: [], tags: [], cast: [], rating: { single: null, dims: {} },
};

function toForm(s: ShowData, dimensions: string[]): Form {
  const photo = new Map((s.cast ?? []).map((c) => [c.id, c.photoPath]));
  const text = { ...s, country: s.country?.[0] };
  return {
    ...(Object.fromEntries(TEXT.map((k) => [k, text[k]?.toString() ?? ""])) as Record<Text, string>),
    genres: s.genres ?? [], studios: s.studios ?? [], tags: s.tags ?? [],
    cast: (s.allPeople ?? []).map((p) => ({ _key: castKey(), name: p.name, type: (p.type as CastType) || "actor", role: p.role ?? "", _photo: photo.get(p.id) })),
    rating: { single: s.userData?.personalRating || null, dims: pickDims(dimensions, s.userData?.dimensionRatings) },
  };
}

const NO_DIMENSIONS: string[] = [];

export function TvShowMetadataEditor({ open, ...props }: TvShowMetadataEditorProps) {
  return open ? <Editor {...props} /> : null;
}

function Editor({ showId, onOpenChange }: Omit<TvShowMetadataEditorProps, "open">) {
  const client = useQueryClient();
  const format = useFormatter();
  const t = useTranslations("metadata");
  const te = useTranslations("metaEdit");
  const ts = useTranslations("show");
  const tw = useTranslations("tvWall");
  const { data: prefs } = useUserPreferences();
  const dimensions = prefs?.tvShowRatingDimensions ?? NO_DIMENSIONS;
  const weights = prefs?.tvShowDimensionWeights;

  const { data: show, isError, refetch } = useQuery<ShowData>({ queryKey: ["tv-show", showId], queryFn: () => getRecord(`/api/tv/${showId}`) });
  const { data: known } = useQuery<{ genres?: string[]; tags?: string[] }>({ queryKey: ["tv-shows", "filters", ""], queryFn: () => getRecord("/api/tv/filters"), staleTime: 60_000 });

  const source = useMemo(() => (show && prefs ? toForm(show, dimensions) : undefined), [show, prefs, dimensions]);
  const form = useDraft(showId, source, EMPTY);
  const { draft, dirty, set } = form;
  const [section, setSection] = useState("basics");
  const [state, setState] = useState<SaveState>("idle");
  const [errors, setErrors] = useState<Partial<Record<keyof Form, string>>>({});
  const art = useArtwork("tvshow", showId);

  const edit = (patch: Partial<Form>) => {
    if (typeof state === "object" || state === "saved") setState("idle");
    if (Object.keys(errors).length) setErrors({});
    set(patch);
  };
  const setDate = (premiereDate: string) => {
    // The year follows the date unless it was set apart on purpose.
    const follow = premiereDate && (!draft.year || draft.year === draft.premiereDate.slice(0, 4));
    edit({ premiereDate, ...(follow ? { year: premiereDate.slice(0, 4) } : {}) });
  };

  const save = async (): Promise<boolean> => {
    const bad: typeof errors = {};
    if (!draft.title.trim()) bad.title = te("required");
    if (draft.year && draft.premiereDate && Number(draft.year) !== parseInt(draft.premiereDate, 10)) bad.year = t("yearDateMismatch");
    if (Object.keys(bad).length) {
      setErrors(bad);
      setSection("basics");
      setState({ error: Object.values(bad)[0]! });
      return false;
    }
    setState("saving");
    const put = (path: string, body: unknown) =>
      fetchOk(`/api/tv/${showId}${path}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    try {
      const body: Record<string, unknown> = {};
      for (const k of TEXT) if (dirty.includes(k)) body[k] = NUMERIC.has(k) ? (draft[k] ? Number(draft[k]) : null) : draft[k].trim() || null;
      for (const k of LISTS) if (dirty.includes(k)) body[k] = draft[k];
      if (dirty.includes("rating")) {
        const personalRating = dimensions.length ? weightedRating(dimensions, draft.rating.dims, weights) : draft.rating.single;
        await put("/user-data", { personalRating, dimensionRatings: dimensions.length ? draft.rating.dims : null });
      }
      if (Object.keys(body).length) await put("", body);
      // Separately, after the rest: ages in the cast are computed from the saved date.
      if (dirty.includes("cast")) await put("", { cast: draft.cast.filter((c) => c.name.trim()).map(({ name, type, role }) => ({ name: name.trim(), type, role })) });
    } catch (e) {
      setState({ error: String(e).includes("403") ? te("noRights") : t("saveFailed") });
      return false;
    }
    form.commit(draft);
    setState("saved");
    void client.invalidateQueries({ queryKey: ["tv-show", showId] });
    void client.invalidateQueries({ queryKey: ["tv-shows"] });
    void client.invalidateQueries({ queryKey: ["tv-next-up"] });
    if (form.isDirty("cast")) void client.invalidateQueries({ queryKey: ["tv-people"] });
    return true;
  };

  /** Props every text tile shares. */
  const f = (k: Text) => ({
    value: draft[k],
    onChange: (v: string) => edit({ [k]: v }),
    dirty: form.isDirty(k),
    onUndo: () => form.reset(k),
    error: errors[k],
  });
  const chips = (k: (typeof LISTS)[number]) => ({
    values: draft[k],
    onChange: (v: string[]) => edit({ [k]: v }),
    dirty: form.isDirty(k),
    onUndo: () => form.reset(k),
  });
  const fail = (error: string) => setState({ error });
  const size = [show?.seasonCount && tw("seasons", { count: show.seasonCount }), show?.episodeCount && tw("episodes", { count: show.episodeCount })].filter(Boolean).join("  ");
  const facts = [
    { label: ts("folder"), value: show?.folderPath?.split(/[\\/]/).pop() ?? "", title: show?.folderPath },
    { label: ts("size"), value: size },
    { label: te("added"), value: show?.dateAdded ? format.dateTime(dbDate(show.dateAdded), { year: "numeric", month: "numeric", day: "numeric" }) : "" },
  ].filter((x) => x.value);

  return (
    <EditorShell
      onClose={() => onOpenChange(false)}
      name={t("editMetadata")}
      title={form.ready ? draft.title || t("title") : (show?.title ?? "")}
      meta={draft.year}
      ambient={show && (show.fanartPath ?? show.posterBlur)}
      art={
        <div className="mt-arts">
          <ArtSlot kind="poster" src={show?.posterPath} label={t("poster")} width={ART_WIDTH.poster} art={art} onError={fail} />
          <ArtSlot kind="fanart" src={show?.fanartPath} label={te("fanart")} width={ART_WIDTH.fanart} art={art} onError={fail} />
        </div>
      }
      facts={facts}
      section={section}
      onSection={setSection}
      changes={dirty.length}
      state={state}
      ready={form.ready}
      failed={isError && !show}
      onRetry={() => void refetch()}
      onSave={save}
      sections={[
        {
          id: "basics",
          label: te("basics"),
          dirty: form.isDirty(...TEXT),
          content: (
            <div className="mt-grid">
              <TextField label={t("title")} className="mt-w2" {...f("title")} />
              <TextField label={t("originalTitle")} className="mt-w2" {...f("originalTitle")} />
              <TextField label={t("tagline")} className="mt-w2" {...f("tagline")} />
              <TextField label={t("sortTitle")} className="mt-w2" {...f("sortName")} />
              <AreaField label={t("overview")} rows={7} className="mt-w4" missing={form.ready && !draft.overview} {...f("overview")} />
              <TextField label={t("premiereDate")} type="date" className="mt-w2" {...f("premiereDate")} missing={form.ready && !draft.premiereDate && !draft.year} onChange={setDate} />
              <TextField label={t("year")} type="number" {...f("year")} />
              <TextField label={t("officialRating")} placeholder="TV-14" {...f("officialRating")} />
              <TextField label={t("country")} className="mt-w2" {...f("country")} />
              <TextField label={te("tmdbScore")} type="number" step="0.1" min={0} max={10} className="mt-w2" {...f("communityRating")} />
              <TextField label="TMDB ID" className="mt-w2" {...f("tmdbId")} link={draft.tmdbId && `https://www.themoviedb.org/tv/${draft.tmdbId}`} />
              <TextField label="IMDb ID" className="mt-w2" {...f("imdbId")} link={draft.imdbId && `https://www.imdb.com/title/${draft.imdbId}`} />
            </div>
          ),
        },
        {
          id: "cast",
          label: t("cast"),
          count: draft.cast.length,
          dirty: form.isDirty("cast"),
          content: <CastEditor rows={draft.cast} onChange={(cast) => edit({ cast })} people="tvPerson" />,
        },
        {
          id: "tags",
          label: te("genresTags"),
          count: draft.genres.length + draft.tags.length + draft.studios.length,
          dirty: form.isDirty(...LISTS),
          content: (
            <div className="mt-grid">
              <ChipField label={t("genres")} className="mt-w4" {...chips("genres")} picks={known?.genres} suggestions={known?.genres} />
              <ChipField label={t("tags")} className="mt-w4" {...chips("tags")} suggestions={known?.tags} />
              <ChipField label={t("studios")} className="mt-w4" {...chips("studios")} />
            </div>
          ),
        },
        {
          id: "personal",
          label: te("myRating"),
          dirty: form.isDirty("rating"),
          content: <Personal draft={draft.rating} saved={show?.userData?.personalRating} onChange={(rating) => edit({ rating })} dimensions={dimensions} weights={weights} touched={form.isDirty("rating")} />,
        },
      ]}
    />
  );
}
