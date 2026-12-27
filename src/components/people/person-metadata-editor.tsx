"use client";

import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { fetchOk } from "@/components/shared/use-error-toast";
import { useUserPreferences } from "@/hooks/use-user-preferences";
import { ArtSlot, useArtwork } from "@/liquid/meta/artwork";
import { CAST_TYPES } from "@/liquid/meta/cast-editor";
import { useDraft } from "@/liquid/meta/draft";
import { EditorShell, type EditorNav, type SaveState } from "@/liquid/meta/editor-shell";
import { AreaField, ChipField, SelectField, TextField } from "@/liquid/meta/fields";
import { Personal } from "@/liquid/meta/personal";
import { ART_WIDTH, getRecord, useNeighbours } from "@/liquid/meta/prefetch";
import { pickDims, weightedRating, type RatingDraft } from "@/liquid/meta/rating";

interface PersonMetadataEditorProps {
  personId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Opened from a list: step through it without closing. */
  nav?: EditorNav;
  /** Called after every successful save. */
  onSaved?: (person: SavedPerson) => void;
}

export interface SavedPerson {
  id: string;
  name: string;
  missing: string[];
}

interface PersonData {
  id: string;
  name: string;
  type: string;
  tmdbId?: string | null;
  imdbId?: string | null;
  overview?: string | null;
  birthDate?: string | null;
  birthYear?: number | null;
  placeOfBirth?: string | null;
  deathDate?: string | null;
  height?: number | null;
  weight?: number | null;
  measurements?: string | null;
  cupSize?: string | null;
  photoPath?: string | null;
  photoBlur?: string | null;
  fanartPath?: string | null;
  fanartSource?: "own" | "movie" | null;
  tags?: string[];
  movies?: { id: string }[];
  userData?: { personalRating?: number | null; dimensionRatings?: Record<string, number> | null } | null;
}

const TEXT = ["name", "type", "overview", "placeOfBirth", "height", "weight", "measurements", "cupSize", "tmdbId", "imdbId"] as const;
type TextKey = (typeof TEXT)[number] | "birth";
interface Form extends Record<TextKey, string> {
  tags: string[];
  rating: RatingDraft;
}

const EMPTY: Form = {
  ...(Object.fromEntries([...TEXT, "birth"].map((k) => [k, ""])) as Record<TextKey, string>),
  tags: [],
  rating: { single: null, dims: {} },
};

const toForm = (p: PersonData, dimensions: string[]): Form => ({
  ...(Object.fromEntries(TEXT.map((k) => [k, p[k]?.toString() ?? ""])) as Record<(typeof TEXT)[number], string>),
  type: p.type || "actor",
  birth: p.birthDate || p.birthYear?.toString() || "",
  tags: p.tags ?? [],
  rating: { single: p.userData?.personalRating || null, dims: pickDims(dimensions, p.userData?.dimensionRatings) },
});

/** Same rule as /api/metadata/incomplete. */
const missingFields = (f: Form, fanart: boolean) => [
  ...(f.overview ? [] : ["overview"]),
  ...(f.birth ? [] : ["date"]),
  ...(fanart ? [] : ["fanart"]),
  ...(f.height ? [] : ["height"]),
  ...(f.cupSize ? [] : ["cupSize"]),
];

/** Full years from "YYYY" or "YYYY-MM-DD" until today, or until death. */
function ageAt(birth: string, death?: string | null): number | null {
  if (!/^\d{4}(-\d{2}-\d{2})?$/.test(birth)) return null;
  const until = death || new Date().toISOString().slice(0, 10);
  const years = Number(until.slice(0, 4)) - Number(birth.slice(0, 4));
  return birth.length > 4 && until.slice(5) < birth.slice(5) ? years - 1 : years;
}

const NO_DIMENSIONS: string[] = [];

export function PersonMetadataEditor({ open, ...props }: PersonMetadataEditorProps) {
  return open ? <Editor {...props} /> : null;
}

function Editor({ personId, onOpenChange, nav, onSaved }: Omit<PersonMetadataEditorProps, "open">) {
  const client = useQueryClient();
  const t = useTranslations("metadata");
  const te = useTranslations("metaEdit");
  const { data: prefs } = useUserPreferences();
  const dimensions = prefs?.personRatingDimensions ?? NO_DIMENSIONS;
  const weights = prefs?.personDimensionWeights;

  const { data: person, isError, refetch } = useQuery<PersonData>({ queryKey: ["person", personId], queryFn: () => getRecord(`/api/people/${personId}`) });
  const { data: known } = useQuery<{ tags?: string[] }>({ queryKey: ["people-filters", ""], queryFn: () => getRecord("/api/people-filters"), staleTime: 60_000 });
  useNeighbours<PersonData>(nav, "person", (p) => [
    [p.photoPath, ART_WIDTH.poster],
    [p.fanartPath, ART_WIDTH.fanart],
    [p.fanartPath, 96],
  ]);

  const source = useMemo(() => (person && prefs ? toForm(person, dimensions) : undefined), [person, prefs, dimensions]);
  const form = useDraft(personId, source, EMPTY);
  const { draft, dirty, set } = form;
  const [section, setSection] = useState("basics");
  const [state, setState] = useState<SaveState>("idle");
  const [errors, setErrors] = useState<Partial<Record<TextKey, string>>>({});
  const [shownId, setShownId] = useState(personId);
  if (shownId !== personId) {
    setShownId(personId);
    setState("idle");
    setErrors({});
  }
  const art = useArtwork("person", personId);
  const borrowed = person?.fanartSource === "movie";

  const edit = (patch: Partial<Form>) => {
    if (typeof state === "object" || state === "saved") setState("idle");
    if (Object.keys(errors).length) setErrors({});
    set(patch);
  };

  const validate = () => {
    const bad: typeof errors = {};
    const birth = draft.birth.trim();
    if (!draft.name.trim()) bad.name = te("required");
    if (birth && !/^\d{4}(-\d{2}-\d{2})?$/.test(birth)) bad.birth = te("birthFormat");
    if (draft.height && !(Number(draft.height) > 0 && Number(draft.height) <= 300)) bad.height = "0–300";
    if (draft.weight && !(Number(draft.weight) > 0 && Number(draft.weight) <= 500)) bad.weight = "0–500";
    if (draft.measurements && !/^\d+-\d+-\d+$/.test(draft.measurements.trim())) bad.measurements = "88-60-90";
    if (draft.cupSize && !/^[A-Z]$/.test(draft.cupSize.trim())) bad.cupSize = "A–Z";
    return bad;
  };

  const save = async (): Promise<boolean> => {
    const bad = validate();
    const first = Object.keys(bad)[0] as TextKey | undefined;
    if (first) {
      const text: Partial<Record<TextKey, string>> = {
        name: te("nameRequired"),
        birth: t("birthInputFormatError"),
        height: t("heightFormatError"),
        weight: t("weightFormatError"),
        measurements: t("measurementsFormatError"),
        cupSize: t("cupSizeFormatError"),
      };
      setErrors(bad);
      setSection("basics");
      setState({ error: text[first] ?? t("saveFailed") });
      return false;
    }
    setState("saving");
    const put = (path: string, body: unknown) =>
      fetchOk(`/api/people/${personId}${path}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    try {
      const body: Record<string, unknown> = {};
      for (const k of TEXT) if (dirty.includes(k)) body[k] = k === "height" || k === "weight" ? (draft[k] ? Number(draft[k]) : null) : draft[k].trim() || null;
      if (dirty.includes("birth")) {
        const b = draft.birth.trim();
        body.birthDate = b.length > 4 ? b : null;
        body.birthYear = b ? Number(b.slice(0, 4)) : null;
      }
      if (dirty.includes("tags")) body.tags = draft.tags.length ? draft.tags : null;
      if (dirty.includes("rating")) {
        const personalRating = dimensions.length ? weightedRating(dimensions, draft.rating.dims, weights) : draft.rating.single;
        await put("/user-data", { personalRating, dimensionRatings: dimensions.length ? draft.rating.dims : null });
      }
      if (Object.keys(body).length) await put("", body);
    } catch (e) {
      setState({ error: String(e).includes("403") ? te("noRights") : t("saveFailed") });
      return false;
    }
    form.commit(draft);
    setState("saved");
    onSaved?.({ id: personId, name: draft.name.trim(), missing: missingFields(draft, !!person?.fanartPath && !borrowed) });
    void client.invalidateQueries({ queryKey: ["person", personId] });
    void client.invalidateQueries({ queryKey: ["people"] });
    if (form.isDirty("tags", "type")) void client.invalidateQueries({ queryKey: ["people-filters"] });
    // Names, ages and ratings are embedded in the casts of their films.
    if (form.isDirty("name", "type", "birth", "rating")) void client.invalidateQueries({ queryKey: ["movie"] });
    return true;
  };

  const f = (k: TextKey) => ({
    value: draft[k],
    onChange: (v: string) => edit({ [k]: v }),
    dirty: form.isDirty(k),
    onUndo: () => form.reset(k),
    error: errors[k],
  });
  const fail = (error: string) => setState({ error });
  const body = draft.measurements.match(/^\d+-(\d+)-(\d+)$/);
  const age = ageAt(draft.birth, person?.deathDate);
  const missing = (k: TextKey) => form.ready && !draft[k];

  return (
    <EditorShell
      onClose={() => onOpenChange(false)}
      name={t("editMetadata")}
      title={form.ready ? draft.name || t("name") : (person?.name ?? "")}
      ambient={person && (person.fanartPath ?? person.photoBlur)}
      nav={nav}
      art={
        <div className="mt-arts">
          <ArtSlot key={`p${personId}`} kind="poster" src={person?.photoPath} label={te("photo")} width={ART_WIDTH.poster} art={art} onError={fail} />
          <ArtSlot key={`f${personId}`} kind="fanart" src={person?.fanartPath} label={te("fanart")} width={ART_WIDTH.fanart} art={art} onError={fail} removable={!borrowed} note={borrowed ? te("borrowed") : undefined} />
        </div>
      }
      facts={person?.movies ? [{ label: te("filmsLabel"), value: te("films", { count: person.movies.length }) }] : []}
      section={section}
      onSection={setSection}
      changes={dirty.length}
      state={state}
      ready={form.ready}
      failed={isError && !person}
      onRetry={() => void refetch()}
      onSave={save}
      sections={[
        {
          id: "basics",
          label: te("basics"),
          dirty: form.isDirty(...TEXT, "birth", "tags"),
          content: (
            <div className="mt-grid">
              <TextField label={t("name")} className="mt-w2" {...f("name")} />
              <SelectField label={te("kind")} className="mt-w2" {...f("type")} options={CAST_TYPES.map((v) => ({ value: v, label: t(v) }))} />
              <TextField label={t("birthDate")} placeholder="1990-05-15 / 1990" className="mt-w2" {...f("birth")} missing={missing("birth")} hint={age && age > 0 && age < 130 ? te("age", { count: age }) : undefined} />
              <TextField label={t("placeOfBirth")} className="mt-w2" {...f("placeOfBirth")} />
              <AreaField label={t("biography")} rows={7} className="mt-w4" {...f("overview")} missing={missing("overview")} />
              <TextField label={t("height")} type="number" {...f("height")} missing={missing("height")} />
              <TextField label={t("weight")} type="number" {...f("weight")} />
              <TextField label={t("measurements")} placeholder="88-60-90" {...f("measurements")} hint={body ? `${t("whr")} ${(Number(body[1]) / Number(body[2])).toFixed(2)}` : undefined} />
              <TextField label={t("cupSize")} placeholder="C" maxLength={1} {...f("cupSize")} onChange={(v) => edit({ cupSize: v.toUpperCase() })} missing={missing("cupSize")} />
              <TextField label="TMDB ID" className="mt-w2" {...f("tmdbId")} link={draft.tmdbId && `https://www.themoviedb.org/person/${draft.tmdbId}`} />
              <TextField label="IMDb ID" className="mt-w2" {...f("imdbId")} link={draft.imdbId && `https://www.imdb.com/name/${draft.imdbId}`} />
              <ChipField label={t("tags")} className="mt-w4" values={draft.tags} onChange={(tags) => edit({ tags })} suggestions={known?.tags} dirty={form.isDirty("tags")} onUndo={() => form.reset("tags")} />
            </div>
          ),
        },
        {
          id: "personal",
          label: te("myRating"),
          dirty: form.isDirty("rating"),
          content: <Personal draft={draft.rating} saved={person?.userData?.personalRating} onChange={(rating) => edit({ rating })} dimensions={dimensions} weights={weights} touched={form.isDirty("rating")} />,
        },
      ]}
    />
  );
}
