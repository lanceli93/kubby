"use client";

import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useFormatter, useTranslations } from "next-intl";
import { fetchOk } from "@/components/shared/use-error-toast";
import { useUserPreferences } from "@/hooks/use-user-preferences";
import { ArtSlot, useArtwork } from "@/liquid/meta/artwork";
import { CastEditor, castKey, type CastRow, type CastType } from "@/liquid/meta/cast-editor";
import { useDraft } from "@/liquid/meta/draft";
import { EditorShell, type EditorNav, type SaveState } from "@/liquid/meta/editor-shell";
import { AreaField, ChipField, TextField } from "@/liquid/meta/fields";
import { ART_WIDTH, dbDate, getRecord, useNeighbours } from "@/liquid/meta/prefetch";
import { Personal } from "@/liquid/meta/personal";
import { pickDims, weightedRating, type RatingDraft } from "@/liquid/meta/rating";

interface MovieMetadataEditorProps {
  movieId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Opened from a list: step through it without closing. */
  nav?: EditorNav;
  /** Called after every successful save. */
  onSaved?: (movie: SavedMovie) => void;
}

export interface SavedMovie {
  id: string;
  title: string;
  year?: number;
  missing: string[];
}

interface MovieData {
  id: string;
  title: string;
  originalTitle?: string | null;
  sortName?: string | null;
  overview?: string | null;
  tagline?: string | null;
  year?: number | null;
  premiereDate?: string | null;
  runtimeMinutes?: number | null;
  communityRating?: number | null;
  officialRating?: string | null;
  country?: string | null;
  genres?: string[];
  studios?: string[];
  tags?: string[];
  posterPath?: string | null;
  posterBlur?: string | null;
  fanartPath?: string | null;
  tmdbId?: string | null;
  imdbId?: string | null;
  filePath?: string;
  videoWidth?: number | null;
  videoHeight?: number | null;
  videoCodec?: string | null;
  dateAdded?: string | null;
  cast?: { id: string; photoPath?: string | null }[];
  allPeople?: { id: string; name: string; type: string; role?: string | null }[];
  userData?: { personalRating?: number | null; dimensionRatings?: Record<string, number> | null } | null;
}

interface Form {
  title: string;
  originalTitle: string;
  sortName: string;
  overview: string;
  tagline: string;
  year: string;
  premiereDate: string;
  runtimeMinutes: string;
  communityRating: string;
  officialRating: string;
  country: string;
  tmdbId: string;
  imdbId: string;
  genres: string[];
  studios: string[];
  tags: string[];
  cast: CastRow[];
  rating: RatingDraft;
}

const TEXT = ["title", "originalTitle", "sortName", "overview", "tagline", "year", "premiereDate", "runtimeMinutes", "communityRating", "officialRating", "country", "tmdbId", "imdbId"] as const;
const NUMERIC = new Set<string>(["year", "runtimeMinutes", "communityRating"]);
const LISTS = ["genres", "studios", "tags"] as const;
const BASICS = TEXT as readonly (keyof Form)[];

const EMPTY: Form = {
  ...(Object.fromEntries(TEXT.map((k) => [k, ""])) as Record<(typeof TEXT)[number], string>),
  genres: [],
  studios: [],
  tags: [],
  cast: [],
  rating: { single: null, dims: {} },
};

function toForm(m: MovieData, dimensions: string[]): Form {
  const photo = new Map((m.cast ?? []).map((c) => [c.id, c.photoPath]));
  return {
    ...(Object.fromEntries(TEXT.map((k) => [k, m[k]?.toString() ?? ""])) as Record<(typeof TEXT)[number], string>),
    genres: m.genres ?? [],
    studios: m.studios ?? [],
    tags: m.tags ?? [],
    cast: (m.allPeople ?? []).map((p) => ({ _key: castKey(), name: p.name, type: (p.type as CastType) || "actor", role: p.role ?? "", _photo: photo.get(p.id) })),
    rating: { single: m.userData?.personalRating || null, dims: pickDims(dimensions, m.userData?.dimensionRatings) },
  };
}

/** Same rule as /api/metadata/incomplete. */
const missingFields = (f: Form, fanart: boolean) => [...(f.overview ? [] : ["overview"]), ...(f.premiereDate || f.year ? [] : ["date"]), ...(fanart ? [] : ["fanart"])];

const NO_DIMENSIONS: string[] = [];

export function MovieMetadataEditor({ open, ...props }: MovieMetadataEditorProps) {
  return open ? <Editor {...props} /> : null;
}

function Editor({ movieId, onOpenChange, nav, onSaved }: Omit<MovieMetadataEditorProps, "open">) {
  const client = useQueryClient();
  const format = useFormatter();
  const t = useTranslations("metadata");
  const te = useTranslations("metaEdit");
  const { data: prefs } = useUserPreferences();
  const dimensions = prefs?.movieRatingDimensions ?? NO_DIMENSIONS;
  const weights = prefs?.movieDimensionWeights;

  const { data: movie, isError, refetch } = useQuery<MovieData>({ queryKey: ["movie", movieId], queryFn: () => getRecord(`/api/movies/${movieId}`) });
  const { data: known } = useQuery<{ genres?: string[]; tags?: string[] }>({ queryKey: ["filters", ""], queryFn: () => getRecord("/api/filters"), staleTime: 60_000 });
  useNeighbours<MovieData>(nav, "movie", (m) => [
    [m.posterPath, ART_WIDTH.poster],
    [m.fanartPath, ART_WIDTH.fanart],
    [m.fanartPath, 96],
  ]);

  const source = useMemo(() => (movie && prefs ? toForm(movie, dimensions) : undefined), [movie, prefs, dimensions]);
  const form = useDraft(movieId, source, EMPTY);
  const { draft, dirty, set } = form;
  const [section, setSection] = useState("basics");
  const [state, setState] = useState<SaveState>("idle");
  const [errors, setErrors] = useState<Partial<Record<keyof Form, string>>>({});
  const [shownId, setShownId] = useState(movieId);
  if (shownId !== movieId) {
    setShownId(movieId);
    setState("idle");
    setErrors({});
  }
  const art = useArtwork("movie", movieId);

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
      fetchOk(`/api/movies/${movieId}${path}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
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
      // The title rides along because the route rejects a body without a plain field.
      if (dirty.includes("cast")) await put("", { cast: draft.cast.filter((c) => c.name.trim()).map(({ name, type, role }) => ({ name: name.trim(), type, role })) });
    } catch (e) {
      setState({ error: String(e).includes("403") ? te("noRights") : t("saveFailed") });
      return false;
    }
    form.commit(draft);
    setState("saved");
    onSaved?.({ id: movieId, title: draft.title.trim(), year: draft.year ? Number(draft.year) : undefined, missing: missingFields(draft, !!movie?.fanartPath) });
    void client.invalidateQueries({ queryKey: ["movie", movieId] });
    void client.invalidateQueries({ queryKey: ["movies"] });
    if (form.isDirty("cast")) void client.invalidateQueries({ queryKey: ["people"] });
    if (form.isDirty("genres", "tags", "year")) void client.invalidateQueries({ queryKey: ["filters"] });
    return true;
  };

  /** Props every text tile shares. */
  const f = (k: (typeof TEXT)[number]) => ({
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
  const resolution = movie?.videoWidth && movie.videoHeight ? `${movie.videoWidth}×${movie.videoHeight}` : null;
  const facts = [
    { label: te("file"), value: movie?.filePath?.split(/[\\/]/).pop() ?? "", title: movie?.filePath },
    { label: te("video"), value: [resolution, movie?.videoCodec?.toUpperCase()].filter(Boolean).join("  ") },
    { label: te("added"), value: movie?.dateAdded ? format.dateTime(dbDate(movie.dateAdded), { year: "numeric", month: "numeric", day: "numeric" }) : "" },
  ].filter((x) => x.value);

  return (
    <EditorShell
      onClose={() => onOpenChange(false)}
      name={t("editMetadata")}
      title={form.ready ? draft.title || t("title") : (movie?.title ?? "")}
      meta={draft.year}
      ambient={movie && (movie.fanartPath ?? movie.posterBlur)}
      nav={nav}
      art={
        <div className="mt-arts">
          <ArtSlot key={`p${movieId}`} kind="poster" src={movie?.posterPath} label={t("poster")} width={ART_WIDTH.poster} art={art} onError={fail} />
          <ArtSlot key={`f${movieId}`} kind="fanart" src={movie?.fanartPath} label={te("fanart")} width={ART_WIDTH.fanart} art={art} onError={fail} />
        </div>
      }
      facts={facts}
      section={section}
      onSection={setSection}
      changes={dirty.length}
      state={state}
      ready={form.ready}
      failed={isError && !movie}
      onRetry={() => void refetch()}
      onSave={save}
      sections={[
        {
          id: "basics",
          label: te("basics"),
          dirty: form.isDirty(...BASICS),
          content: (
            <div className="mt-grid">
              <TextField label={t("title")} className="mt-w2" {...f("title")} />
              <TextField label={t("originalTitle")} className="mt-w2" {...f("originalTitle")} />
              <TextField label={t("tagline")} className="mt-w2" {...f("tagline")} />
              <TextField label={t("sortTitle")} className="mt-w2" {...f("sortName")} />
              <AreaField label={t("overview")} rows={7} className="mt-w4" missing={form.ready && !draft.overview} {...f("overview")} />
              <TextField label={t("premiereDate")} type="date" {...f("premiereDate")} missing={form.ready && !draft.premiereDate && !draft.year} onChange={setDate} />
              <TextField label={t("year")} type="number" {...f("year")} />
              <TextField label={te("runtime")} type="number" min={0} {...f("runtimeMinutes")} />
              <TextField label={t("officialRating")} placeholder="PG-13" {...f("officialRating")} />
              <TextField label={t("country")} className="mt-w2" {...f("country")} />
              <TextField label={te("tmdbScore")} type="number" step="0.1" min={0} max={10} className="mt-w2" {...f("communityRating")} />
              <TextField label="TMDB ID" className="mt-w2" {...f("tmdbId")} link={draft.tmdbId && `https://www.themoviedb.org/movie/${draft.tmdbId}`} />
              <TextField label="IMDb ID" className="mt-w2" {...f("imdbId")} link={draft.imdbId && `https://www.imdb.com/title/${draft.imdbId}`} />
            </div>
          ),
        },
        {
          id: "cast",
          label: t("cast"),
          count: draft.cast.length,
          dirty: form.isDirty("cast"),
          content: <CastEditor rows={draft.cast} onChange={(cast) => edit({ cast })} />,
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
          content: <Personal draft={draft.rating} saved={movie?.userData?.personalRating} onChange={(rating) => edit({ rating })} dimensions={dimensions} weights={weights} touched={form.isDirty("rating")} />,
        },
      ]}
    />
  );
}
