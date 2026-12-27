"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { ExternalLink, Eye, EyeOff, Loader2 } from "lucide-react";
import { useErrorToast, fetchOk } from "@/components/shared/use-error-toast";
import { Button } from "@/components/ui/button";
import { GlassToast } from "@/components/ui/glass-toast";
import { Switch } from "@/components/ui/switch";
import { LiquidConfirm } from "@/liquid/meta/confirm";
import { getRecord } from "@/liquid/meta/prefetch";
import { LiquidPage, LiquidSection } from "@/liquid/shell/liquid-page";
import "@/liquid/meta/meta.css";

interface ScraperSettings {
  tmdbApiKey: string;
  configured: boolean;
}
interface Library {
  id: string;
  name: string;
  type: string;
  scraperEnabled: boolean;
  jellyfinCompat: boolean;
  movieCount: number;
}

const SCRAPED_TYPES = new Set(["movie", "tvshow"]);
const json = (method: string, body: unknown): RequestInit => ({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

export default function MetadataProvidersPage() {
  const t = useTranslations("dashboard");
  const te = useTranslations("metaEdit");
  const tc = useTranslations("common");
  const client = useQueryClient();
  const { showError, errorToast } = useErrorToast();
  const [done, setDone] = useState<string | null>(null);
  const say = (text: string) => {
    setDone(text);
    setTimeout(() => setDone((d) => (d === text ? null : d)), 2200);
  };

  const { data: tmdb } = useQuery<ScraperSettings>({ queryKey: ["settings", "scraper"], queryFn: () => getRecord("/api/settings/scraper") });
  const { data: nfo } = useQuery<{ enabled: boolean }>({ queryKey: ["settings", "nfo-writeback"], queryFn: () => getRecord("/api/settings/nfo-writeback") });
  const { data: libraries } = useQuery<Library[]>({ queryKey: ["libraries"], queryFn: () => getRecord("/api/libraries") });
  const scraped = Array.isArray(libraries) ? libraries.filter((l) => SCRAPED_TYPES.has(l.type)) : [];

  const [key, setKey] = useState("");
  const [visible, setVisible] = useState(false);
  const [replacing, setReplacing] = useState(false);
  const [removing, setRemoving] = useState(false);
  const refresh = () => client.invalidateQueries({ queryKey: ["settings", "scraper"] });

  const store = useMutation({
    mutationFn: async (value: string) => {
      const r = await fetch("/api/settings/scraper", json("PUT", { tmdbApiKey: value }));
      if (r.status === 403) throw new Error(te("noRights"));
      if (!r.ok) throw new Error(t("apiKeyInvalid"));
    },
    onSuccess: async () => {
      await refresh();
      setKey("");
      setVisible(false);
      setReplacing(false);
      say(t("apiKeySaved"));
    },
  });
  const remove = useMutation({
    mutationFn: () => fetchOk("/api/settings/scraper", { method: "DELETE" }),
    onSuccess: async () => {
      await refresh();
      say(t("apiKeyRemoved"));
    },
    onError: () => showError(t("apiKeyRemoveFailed")),
    onSettled: () => setRemoving(false),
  });
  const writeback = useMutation({
    mutationFn: (enabled: boolean) => fetchOk("/api/settings/nfo-writeback", json("PUT", { enabled })),
    onMutate: (enabled) => client.setQueryData(["settings", "nfo-writeback"], { enabled }),
    onError: (_e, enabled) => {
      client.setQueryData(["settings", "nfo-writeback"], { enabled: !enabled });
      showError(te("settingFailed"));
    },
  });

  const editing = replacing || tmdb?.configured === false;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (key.trim() && !store.isPending) store.mutate(key.trim());
  };

  return (
    <LiquidPage width="text" title={t("metadataProviders")}>
      <LiquidSection
        title="TMDB"
        description={te("tmdbDesc")}
        actions={
          tmdb && (
            <span className="mt-badge" data-on={tmdb.configured || undefined}>
              {tmdb.configured ? te("connected") : te("notConnected")}
            </span>
          )
        }
      >
        {editing ? (
          <form className="mt-key" onSubmit={submit}>
            <label htmlFor="tmdb-key">{t("tmdbApiKey")}</label>
            <div>
              <span>
                <input
                  id="tmdb-key"
                  type={visible ? "text" : "password"}
                  value={key}
                  autoFocus={replacing}
                  autoComplete="off"
                  spellCheck={false}
                  aria-invalid={store.isError || undefined}
                  onChange={(e) => {
                    setKey(e.target.value);
                    if (store.isError) store.reset();
                  }}
                />
                <button type="button" className="focus-ring" onClick={() => setVisible(!visible)} aria-label={visible ? te("hideKey") : te("showKey")} title={visible ? te("hideKey") : te("showKey")}>
                  {visible ? <EyeOff /> : <Eye />}
                </button>
              </span>
              <Button type="submit" disabled={!key.trim() || store.isPending} className="h-10 min-w-20">
                {store.isPending ? <Loader2 className="animate-spin" /> : tc("save")}
              </Button>
              {replacing && (
                <Button
                  type="button"
                  variant="ghost"
                  className="h-10"
                  onClick={() => {
                    setReplacing(false);
                    setKey("");
                    store.reset();
                  }}
                >
                  {tc("cancel")}
                </Button>
              )}
            </div>
            <p data-error={store.isError || undefined} role={store.isError ? "alert" : undefined}>
              {store.isError ? (
                store.error.message
              ) : (
                <a href="https://www.themoviedb.org/settings/api" target="_blank" rel="noreferrer">
                  {te("getKey")}
                  <ExternalLink />
                </a>
              )}
            </p>
          </form>
        ) : (
          <div className="mt-setting">
            <div>
              <p>{t("tmdbApiKey")}</p>
              <code>{tmdb?.tmdbApiKey ?? " "}</code>
            </div>
            <div className="flex gap-1.5">
              <Button variant="outline" disabled={!tmdb} onClick={() => setReplacing(true)}>
                {te("changeKey")}
              </Button>
              <Button variant="ghost" disabled={!tmdb} onClick={() => setRemoving(true)}>
                {te("remove")}
              </Button>
            </div>
          </div>
        )}
      </LiquidSection>

      {scraped.length > 0 && (
        <LiquidSection
          title={te("scrapeOnScan")}
          description={te("scrapeOnScanDesc")}
          actions={
            <Button asChild variant="ghost">
              <Link href="/dashboard/libraries">{te("toLibraries")}</Link>
            </Button>
          }
        >
          <ul className="mt-libs">
            {scraped.map((l) => (
              <li key={l.id}>
                <span>{l.name}</span>
                <small>{l.type === "movie" ? t("itemCountMovies", { count: l.movieCount }) : t("itemCountEpisodes", { count: l.movieCount })}</small>
                <em data-on={(l.scraperEnabled && tmdb?.configured) || undefined}>{!l.scraperEnabled ? te("localOnly") : tmdb?.configured ? te("fromTmdb") : te("needsKey")}</em>
              </li>
            ))}
          </ul>
        </LiquidSection>
      )}

      <LiquidSection>
        <label className="mt-setting cursor-pointer">
          <div>
            <p>{t("nfoWriteback")}</p>
            <small>{te("nfoDesc")}</small>
          </div>
          <Switch checked={nfo?.enabled ?? true} disabled={!nfo || writeback.isPending} onCheckedChange={(v) => writeback.mutate(v)} aria-label={t("nfoWriteback")} />
        </label>
      </LiquidSection>

      <LiquidConfirm open={removing} onOpenChange={setRemoving} busy={remove.isPending} title={t("removeApiKeyConfirmTitle")} description={t("removeApiKeyConfirmDesc")} confirmLabel={te("remove")} onConfirm={() => remove.mutate()} />
      <GlassToast visible={!!done}>{done}</GlassToast>
      {errorToast}
    </LiquidPage>
  );
}
