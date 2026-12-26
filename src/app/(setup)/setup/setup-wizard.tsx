"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { setLocale } from "@/i18n/locale";
import { Eye, EyeOff, FolderOpen, Check, X, Plus, Sparkles, Settings2, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, ConfirmDialog } from "@/liquid/settings/kit";
import { AuthPanel, StepDots } from "@/liquid/settings/auth";
import { FolderPicker } from "@/components/library/folder-picker";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";

export function SetupWizard() {
  const router = useRouter();
  const t = useTranslations("setup");
  const tc = useTranslations("common");
  const tAuth = useTranslations("auth");

  const [step, setStep] = useState(1);
  const [slideDir, setSlideDir] = useState<"right" | "left">("right");
  const [selectedLocale, setSelectedLocale] = useState("en");

  // Setup path fork: "wizard" = manual 4-step flow, "choose" = fork screen,
  // "seeding" = demo SSE progress, "ready" = demo credentials
  const [screen, setScreen] = useState<"wizard" | "choose" | "seeding" | "ready">("wizard");
  const [demoConfirmOpen, setDemoConfirmOpen] = useState(false);
  const [demoPhase, setDemoPhase] = useState<"download" | "prepare" | "cinema" | "tv" | "photos" | "music" | "done">("download");
  const [demoCurrent, setDemoCurrent] = useState(0);
  const [demoTotal, setDemoTotal] = useState(0);
  const [demoCreds, setDemoCreds] = useState<{ username: string; password: string }>({ username: "demo", password: "demo" });

  // Step 2: Admin
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  // Step 3: Library
  const [libraryName, setLibraryName] = useState("");
  const [libraryType, setLibraryType] = useState("movie");
  const [folderPaths, setFolderPaths] = useState<string[]>([]);
  const [newFolderPath, setNewFolderPath] = useState("");
  const [folderPickerOpen, setFolderPickerOpen] = useState(false);
  const [jellyfinCompat, setJellyfinCompat] = useState(false);
  const [jellyfinCompatConfirmOpen, setJellyfinCompatConfirmOpen] = useState(false);
  const [scraperEnabled, setScraperEnabled] = useState(false);
  const [tmdbApiKey, setTmdbApiKey] = useState("");
  const [tmdbApiKeyError, setTmdbApiKeyError] = useState("");

  // Errors & loading
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleLanguageSelect(locale: string) {
    setSelectedLocale(locale);
    await setLocale(locale);
    router.refresh();
  }

  function handleLanguageNext() {
    setSlideDir("right");
    setScreen("choose");
  }

  function handleChooseManual() {
    setSlideDir("right");
    setScreen("wizard");
    setStep(2);
  }

  const demoPhaseLabel: Record<typeof demoPhase, string> = {
    download: t("demoPhaseDownload"),
    prepare: t("demoPhasePrepare"),
    cinema: t("demoPhaseCinema"),
    tv: t("demoPhaseTv"),
    photos: t("demoPhasePhotos"),
    music: t("demoPhaseMusic"),
    done: t("demoPhaseMusic"),
  };

  const isDownloadPhase = demoPhase === "download";

  async function handleStartDemo() {
    setDemoConfirmOpen(false);
    setError("");
    setDemoPhase("download");
    setDemoCurrent(0);
    setDemoTotal(0);
    setSlideDir("right");
    setScreen("seeding");
    try {
      const res = await fetch("/api/setup/demo", { method: "POST" });
      if (!res.ok || !res.body) {
        setError("Something went wrong");
        return;
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const parts = buf.split("\n\n");
        buf = parts.pop() || "";
        for (const part of parts) {
          const line = part.replace(/^data: /, "").trim();
          if (!line) continue;
          const evt = JSON.parse(line);
          if (evt.error) {
            setError(evt.error);
            return;
          }
          if (evt.done) {
            setDemoCreds({ username: evt.username, password: evt.password });
            setScreen("ready");
            return;
          }
          if (evt.phase) setDemoPhase(evt.phase);
          if (typeof evt.current === "number") setDemoCurrent(evt.current);
          if (typeof evt.total === "number") setDemoTotal(evt.total);
        }
      }
    } catch {
      setError("Something went wrong");
    }
  }

  function handleAdminNext() {
    setError("");
    if (!username.trim()) {
      setError(t("usernameRequired"));
      return;
    }
    if (password.length < 1) {
      setError(tAuth("passwordRequired"));
      return;
    }
    if (password !== confirmPassword) {
      setError(tAuth("passwordsDoNotMatch"));
      return;
    }
    setSlideDir("right");
    setStep(3);
  }

  async function handleComplete(skipLibrary: boolean) {
    setLoading(true);
    setError("");
    try {
      const body: Record<string, unknown> = {
        username,
        password,
        locale: selectedLocale,
      };
      // Auto-include any pending folder path that wasn't explicitly added
      const allPaths = newFolderPath.trim()
        ? [...folderPaths, newFolderPath.trim()]
        : folderPaths;
      if (!skipLibrary && allPaths.length > 0) {
        if (!libraryName.trim()) {
          setError(t("libraryNameRequired"));
          setLoading(false);
          return;
        }
        if (scraperEnabled && !tmdbApiKey.trim()) {
          setError(t("tmdbApiKeyRequired"));
          setLoading(false);
          return;
        }
        body.libraryName = libraryName.trim();
        body.libraryType = libraryType;
        body.folderPaths = allPaths;
        body.jellyfinCompat = jellyfinCompat;
        body.scraperEnabled = scraperEnabled;
        if (scraperEnabled && tmdbApiKey.trim()) {
          body.tmdbApiKey = tmdbApiKey.trim();
        }
      }

      const res = await fetch("/api/setup/complete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      if (!res.ok) {
        const data = await res.json();
        setError(data.error || "Setup failed");
        setLoading(false);
        return;
      }

      setStep(4);
    } catch {
      setError("Something went wrong");
    }
    setLoading(false);
  }

  const enter = `animate-in fade-in-0 duration-150 ${slideDir === "right" ? "slide-in-from-right-2" : "slide-in-from-left-2"}`;

  const PasswordField = ({
    label,
    value,
    onChange,
    placeholder,
    shown,
    onToggle,
    autoComplete,
  }: {
    label: string;
    value: string;
    onChange: (v: string) => void;
    placeholder: string;
    shown: boolean;
    onToggle: () => void;
    autoComplete: string;
  }) => (
    <Field label={label}>
      <div className="relative">
        <Input
          type={shown ? "text" : "password"}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          autoComplete={autoComplete}
          className="h-11 pr-11"
        />
        <button
          type="button"
          onClick={onToggle}
          aria-label={label}
          aria-pressed={shown}
          className="absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer text-[var(--lq-text-3)] transition-colors hover:text-foreground"
        >
          {shown ? <EyeOff className="h-[1.1rem] w-[1.1rem]" /> : <Eye className="h-[1.1rem] w-[1.1rem]" />}
        </button>
      </div>
    </Field>
  );

  const choice = (selected: boolean) =>
    `flex cursor-pointer rounded-[1.1rem] text-left transition-colors ${
      selected ? "bg-white/[0.15] text-white" : "bg-white/[0.06] text-[var(--lq-text-2)] hover:bg-white/[0.1] hover:text-foreground"
    }`;

  const errorLine = error && (
    <p className="text-[0.9rem] text-destructive" role="alert">
      {error}
    </p>
  );

  const addPath = (p: string) => {
    if (p.trim()) setFolderPaths((prev) => [...prev, p.trim()]);
    setNewFolderPath("");
  };

  // Step 1: language
  if (screen === "wizard" && step === 1) {
    return (
      <AuthPanel wide className={enter}>
        <div className="flex flex-col items-center gap-1.5 text-center">
          <h2 className="text-[1.25rem] font-semibold">{t("welcomeToKubby")}</h2>
          <p className="text-[0.93rem] text-[var(--lq-text-2)]">{t("selectYourLanguage")}</p>
        </div>
        <div className="grid grid-cols-2 gap-3">
          {[
            { value: "en", mark: "EN", name: "English" },
            { value: "zh", mark: "中", name: "中文" },
          ].map((l) => (
            <button
              key={l.value}
              type="button"
              aria-pressed={selectedLocale === l.value}
              onClick={() => handleLanguageSelect(l.value)}
              className={`${choice(selectedLocale === l.value)} flex-col items-center justify-center gap-1.5 py-7`}
            >
              <span className="text-[1.6rem] font-bold leading-none">{l.mark}</span>
              <span className="text-[0.93rem]">{l.name}</span>
            </button>
          ))}
        </div>
        <Button type="button" onClick={handleLanguageNext} className="h-11 w-full text-[0.95rem]">
          {tc("next")}
        </Button>
        <StepDots current={1} />
      </AuthPanel>
    );
  }

  // Step 2: admin account
  if (screen === "wizard" && step === 2) {
    return (
      <AuthPanel className={enter}>
        <h2 className="text-center text-[1.25rem] font-semibold">{t("createAdminAccount")}</h2>
        <div className="flex flex-col gap-4">
          <Field label={tAuth("username")}>
            <Input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder={t("enterAdminUsername")}
              autoComplete="username"
              className="h-11"
              autoFocus
            />
          </Field>
          {PasswordField({
            label: tAuth("password"),
            value: password,
            onChange: setPassword,
            placeholder: t("enterPassword"),
            shown: showPassword,
            onToggle: () => setShowPassword(!showPassword),
            autoComplete: "new-password",
          })}
          {PasswordField({
            label: tAuth("confirmPassword"),
            value: confirmPassword,
            onChange: setConfirmPassword,
            placeholder: t("confirmYourPassword"),
            shown: showConfirm,
            onToggle: () => setShowConfirm(!showConfirm),
            autoComplete: "new-password",
          })}
        </div>
        {errorLine}
        <div className="flex gap-3">
          <Button type="button" variant="ghost" onClick={() => { setSlideDir("left"); setStep(1); }} className="h-11 flex-1">
            {tc("back")}
          </Button>
          <Button type="button" onClick={handleAdminNext} className="h-11 flex-[2] text-[0.95rem]">
            {tc("next")}
          </Button>
        </div>
        <StepDots current={2} />
      </AuthPanel>
    );
  }

  // Step 3: first library
  if (screen === "wizard" && step === 3) {
    const scrapes = libraryType === "movie" || libraryType === "tvshow";
    return (
      <AuthPanel wide className={enter}>
        <h2 className="text-center text-[1.25rem] font-semibold">{t("addMediaLibrary")}</h2>

        <div className="-mx-1 flex max-h-[min(30rem,calc(100dvh-24rem))] flex-col gap-4 overflow-y-auto px-1 py-1">
          <Field label={t("libraryName")}>
            <Input
              type="text"
              value={libraryName}
              onChange={(e) => setLibraryName(e.target.value)}
              placeholder={t("libraryNamePlaceholder")}
              className="h-11"
            />
          </Field>

          <Field label={t("libraryType")}>
            <Select
              value={libraryType}
              onValueChange={(value) => {
                setLibraryType(value);
                // Photo/music have no scraper/NFO concept: drop any state carried over from a
                // movie/tvshow selection so it can't be silently sent to the server.
                if (value === "photo" || value === "music") {
                  setScraperEnabled(false);
                  setJellyfinCompat(false);
                  setTmdbApiKey("");
                  setTmdbApiKeyError("");
                }
              }}
            >
              <SelectTrigger className="h-11 w-full">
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

          <div className="flex flex-col gap-1.5">
            <span className="text-[0.84rem] font-medium text-[var(--lq-text-2)]">{t("folderPath")}</span>
            {folderPaths.map((p, idx) => (
              <div key={idx} className="flex min-w-0 items-center gap-1.5">
                <Input
                  value={p}
                  onChange={(e) => setFolderPaths(folderPaths.map((x, i) => (i === idx ? e.target.value : x)))}
                  className="h-11 min-w-0 flex-1 font-mono text-[0.84rem]"
                  aria-label={t("folderPath")}
                />
                <Button type="button" variant="ghost" size="icon" aria-label={tc("cancel")} onClick={() => setFolderPaths(folderPaths.filter((_, i) => i !== idx))}>
                  <X className="h-4 w-4" />
                </Button>
              </div>
            ))}
            <div className="flex min-w-0 items-center gap-1.5">
              <Input
                value={newFolderPath}
                onChange={(e) => setNewFolderPath(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && newFolderPath.trim()) {
                    e.preventDefault();
                    addPath(newFolderPath);
                  }
                }}
                placeholder={t("folderPathPlaceholder")}
                className="h-11 min-w-0 flex-1 font-mono text-[0.84rem]"
              />
              <Button type="button" variant="outline" size="icon" aria-label={t("selectFolder")} title={t("selectFolder")} onClick={() => setFolderPickerOpen(true)}>
                <FolderOpen className="h-4 w-4" />
              </Button>
              <Button type="button" variant="outline" size="icon" aria-label="+" disabled={!newFolderPath.trim()} onClick={() => addPath(newFolderPath)}>
                <Plus className="h-4 w-4" />
              </Button>
            </div>
          </div>

          {scrapes && (
            <div className="flex flex-col divide-y divide-[var(--lq-hair)]">
              <div className="flex items-center justify-between gap-4 pb-3.5">
                <div className="min-w-0">
                  <p className="text-[0.93rem] font-medium">{t("metadataDownloaders")}</p>
                  <p className="mt-0.5 text-[0.84rem] leading-snug text-[var(--lq-text-2)]">TheMovieDb · {t("metadataDownloadersDesc")}</p>
                </div>
                <Switch checked={scraperEnabled} onCheckedChange={setScraperEnabled} aria-label="TheMovieDb" />
              </div>
              {scraperEnabled && (
                <div className="py-3.5">
                  <Field label={t("tmdbApiKey")}>
                    <Input
                      type="text"
                      value={tmdbApiKey}
                      onChange={(e) => { setTmdbApiKey(e.target.value); setTmdbApiKeyError(""); }}
                      placeholder={t("tmdbApiKeyPlaceholder")}
                      className="h-11 font-mono text-[0.84rem]"
                    />
                  </Field>
                  {tmdbApiKeyError && <p className="mt-1.5 text-[0.84rem] text-destructive" role="alert">{tmdbApiKeyError}</p>}
                  <a
                    href="https://www.themoviedb.org/settings/api"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-1.5 inline-block text-[0.84rem] text-primary hover:underline"
                  >
                    {t("getTmdbApiKey")}
                  </a>
                </div>
              )}
              <div className="flex items-center justify-between gap-4 pt-3.5">
                <div className="min-w-0">
                  <p className="text-[0.93rem] font-medium">{t("jellyfinCompatMode")}</p>
                  <p className="mt-0.5 text-[0.84rem] leading-snug text-[var(--lq-text-2)]">{t("jellyfinCompatDesc")}</p>
                </div>
                <Switch
                  checked={jellyfinCompat}
                  aria-label={t("jellyfinCompatMode")}
                  onCheckedChange={(checked) => {
                    if (checked) setJellyfinCompatConfirmOpen(true);
                    else setJellyfinCompat(false);
                  }}
                />
              </div>
            </div>
          )}
        </div>

        {errorLine}

        <div className="flex gap-3">
          <Button type="button" variant="ghost" disabled={loading} onClick={() => { setSlideDir("left"); setStep(2); }} className="h-11 flex-1">
            {tc("back")}
          </Button>
          <Button type="button" disabled={loading} onClick={() => handleComplete(false)} className="h-11 flex-[2] text-[0.95rem]">
            {loading ? tc("loading") : tc("next")}
          </Button>
        </div>
        <button
          type="button"
          onClick={() => handleComplete(true)}
          disabled={loading}
          className="cursor-pointer text-center text-[0.86rem] text-[var(--lq-text-2)] transition-colors hover:text-foreground disabled:opacity-50"
        >
          {t("skipForNow")}
        </button>
        <StepDots current={3} />

        <FolderPicker open={folderPickerOpen} onOpenChange={setFolderPickerOpen} onSelect={(p) => addPath(p)} />
        <ConfirmDialog
          open={jellyfinCompatConfirmOpen}
          onOpenChange={setJellyfinCompatConfirmOpen}
          title={t("jellyfinCompatConfirmTitle")}
          desc={t("jellyfinCompatConfirmDesc")}
          confirmLabel={tc("enable")}
          onConfirm={() => {
            setJellyfinCompat(true);
            setJellyfinCompatConfirmOpen(false);
          }}
        />
      </AuthPanel>
    );
  }

  // Step 4: done
  if (screen === "wizard" && step === 4) {
    return (
      <AuthPanel className={`items-center text-center ${enter}`}>
        <div className="flex h-14 w-14 items-center justify-center rounded-full bg-white/[0.1]">
          <Check className="h-7 w-7" />
        </div>
        <div className="flex flex-col gap-1.5">
          <h2 className="text-[1.4rem] font-semibold">{t("youreAllSet")}</h2>
          <p className="text-[0.93rem] text-[var(--lq-text-2)]">{t("setupCompleteDesc")}</p>
        </div>
        <Button type="button" onClick={() => router.push("/login")} className="h-11 w-full text-[0.95rem]">
          {t("goToSignIn")}
        </Button>
        <StepDots current={4} />
      </AuthPanel>
    );
  }

  // Fork: manual or demo
  if (screen === "choose") {
    return (
      <AuthPanel wide className={enter}>
        <h2 className="text-center text-[1.25rem] font-semibold">{t("chooseSetupTitle")}</h2>
        <div className="flex flex-col gap-3">
          <button type="button" onClick={handleChooseManual} className={`${choice(false)} items-start gap-4 p-5`}>
            <Settings2 className="mt-0.5 h-5 w-5 shrink-0" />
            <span className="flex flex-col gap-1">
              <span className="text-[0.95rem] font-semibold text-foreground">{t("manualSetupTitle")}</span>
              <span className="text-[0.84rem] leading-relaxed">{t("manualSetupDesc")}</span>
            </span>
          </button>
          <button type="button" onClick={() => setDemoConfirmOpen(true)} className={`${choice(false)} items-start gap-4 p-5`}>
            <Sparkles className="mt-0.5 h-5 w-5 shrink-0" />
            <span className="flex flex-col gap-1">
              <span className="text-[0.95rem] font-semibold text-foreground">{t("demoSetupTitle")}</span>
              <span className="text-[0.84rem] leading-relaxed">{t("demoSetupDesc")}</span>
            </span>
          </button>
        </div>
        <button
          type="button"
          onClick={() => { setSlideDir("left"); setScreen("wizard"); setStep(1); }}
          className="cursor-pointer text-center text-[0.86rem] text-[var(--lq-text-2)] transition-colors hover:text-foreground"
        >
          {tc("back")}
        </button>
        <ConfirmDialog
          open={demoConfirmOpen}
          onOpenChange={setDemoConfirmOpen}
          title={t("demoConfirmTitle")}
          desc={t("demoConfirmDesc")}
          confirmLabel={t("startDemo")}
          onConfirm={handleStartDemo}
        />
      </AuthPanel>
    );
  }

  // Demo data is being set up
  if (screen === "seeding") {
    return (
      <AuthPanel className={`items-center text-center ${enter}`}>
        <Loader2 className="h-8 w-8 animate-spin text-[var(--lq-text-2)]" />
        <div className="flex flex-col gap-1.5">
          <h2 className="text-[1.4rem] font-semibold">{t("demoSeedingTitle")}</h2>
          <p className="text-[0.93rem] text-[var(--lq-text-2)]">{demoPhaseLabel[demoPhase]}</p>
        </div>

        {demoTotal > 0 && (
          <div className="flex w-full flex-col gap-2">
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
              <div
                className="h-full rounded-full bg-[#aab3ff] transition-all duration-300"
                style={{ width: `${Math.min(100, Math.round((demoCurrent / demoTotal) * 100))}%` }}
              />
            </div>
            <span className="text-[0.82rem] text-[var(--lq-text-3)]">
              {isDownloadPhase
                ? `${(demoCurrent / 1024 / 1024).toFixed(1)} / ${(demoTotal / 1024 / 1024).toFixed(1)} MB`
                : `${demoCurrent} / ${demoTotal}`}
            </span>
          </div>
        )}
        {isDownloadPhase && demoTotal === 0 && !error && (
          <span className="text-[0.82rem] text-[var(--lq-text-3)]">{t("demoDownloadHint")}</span>
        )}

        {error && (
          <div className="flex w-full flex-col items-center gap-4">
            {errorLine}
            <Button type="button" variant="outline" className="h-11 w-full" onClick={() => { setSlideDir("left"); setError(""); setScreen("choose"); }}>
              {tc("back")}
            </Button>
          </div>
        )}
      </AuthPanel>
    );
  }

  // Demo ready
  return (
    <AuthPanel className={`items-center text-center ${enter}`}>
      <div className="flex h-14 w-14 items-center justify-center rounded-full bg-white/[0.1]">
        <Check className="h-7 w-7" />
      </div>
      <div className="flex flex-col gap-1.5">
        <h2 className="text-[1.4rem] font-semibold">{t("demoReadyTitle")}</h2>
        <p className="text-[0.93rem] text-[var(--lq-text-2)]">{t("demoReadyDesc")}</p>
      </div>
      <div className="flex w-full flex-col gap-1 text-left">
        {[
          { label: t("demoUsername"), value: demoCreds.username },
          { label: t("demoPassword"), value: demoCreds.password },
        ].map((r) => (
          <div key={r.label} className="flex items-center justify-between gap-4 rounded-[0.8rem] bg-white/[0.055] px-3.5 py-2.5">
            <span className="text-[0.86rem] text-[var(--lq-text-2)]">{r.label}</span>
            <span className="truncate font-mono text-[0.9rem]">{r.value}</span>
          </div>
        ))}
      </div>
      <Button type="button" onClick={() => router.push("/login")} className="h-11 w-full text-[0.95rem]">
        {t("goToSignIn")}
      </Button>
    </AuthPanel>
  );
}
