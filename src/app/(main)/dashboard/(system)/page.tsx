"use client";

import { useState, useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshCw, Plus, UserPlus, UserX, Trash2, AlertTriangle, ShieldAlert } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { signOut } from "next-auth/react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { LiquidPage, LiquidSection } from "@/liquid/shell/liquid-page";
import { ConfirmDialog, Row, Rows, useSettingsToast } from "@/liquid/settings/kit";
import { formatRelative } from "@/liquid/settings/time";
import { useAllScans, useScanActions } from "@/providers/scan-provider";

interface LibraryUsage {
  libraryId: string;
  libraryName: string;
  type: string;
  bytes: number;
  formatted: string;
  itemCount: number;
}

interface DashboardStats {
  totalItems: number;
  totalLibraries: number;
  totalUsers: number;
  diskUsage: string;
  diskUsageBytes: number;
  libraryUsage: LibraryUsage[];
}

// Structured feed row from /api/dashboard/activity — the message is built here
// from i18n keys so it follows the UI locale.
interface Activity {
  id: string;
  kind:
    | "libraryCreated"
    | "libraryScanned"
    | "moviesAdded"
    | "tvShowsAdded"
    | "photosAdded"
    | "albumsAdded"
    | "userCreated";
  name: string | null;
  library: string | null;
  count: number;
  timestamp: string;
}

// GET /api/setup/demo. Account fields are only present for admin sessions.
interface DemoStatus {
  hasDemo: boolean;
  hasDemoUser?: boolean;
  seededAt?: string | null;
  isCurrentUserDemo?: boolean;
  demoIsLastAdmin?: boolean;
  otherUserCount?: number;
}

interface LibraryRef {
  id: string;
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <span className="text-[0.84rem] text-[var(--lq-text-2)]">{label}</span>
      <span className="truncate text-[1.9rem] font-semibold leading-tight tracking-tight tabular-nums">{value}</span>
    </div>
  );
}

export default function DashboardPage() {
  const t = useTranslations("dashboard");
  const locale = useLocale();
  const queryClient = useQueryClient();
  const router = useRouter();

  const { data: stats } = useQuery<DashboardStats>({
    queryKey: ["dashboard-stats"],
    queryFn: () => fetch("/api/dashboard/stats").then((r) => r.json()),
  });

  const { data: activityData } = useQuery<Activity[]>({
    queryKey: ["dashboard-activity"],
    queryFn: () => fetch("/api/dashboard/activity").then((r) => r.json()),
  });
  const activities = Array.isArray(activityData) ? activityData : [];

  // Shared with the header "Demo" badge — invalidating it hides both.
  const { data: demoStatus } = useQuery<DemoStatus>({
    queryKey: ["demo-status"],
    queryFn: () => fetch("/api/setup/demo").then((r) => r.json()),
  });

  // Scan All — same per-library fan-out as the Libraries page.
  const { data: libraries = [] } = useQuery<LibraryRef[]>({
    queryKey: ["libraries"],
    queryFn: () => fetch("/api/libraries").then((r) => r.json()),
  });
  const scansMap = useAllScans();
  const { startScan } = useScanActions();
  const anyScanning = libraries.some((lib) => scansMap.get(lib.id)?.scanning);
  const scanAll = () => {
    libraries.forEach((lib) => {
      if (!scansMap.get(lib.id)?.scanning) startScan(lib.id);
    });
  };

  // Demo Data panel state
  const [clearOpen, setClearOpen] = useState(false);
  const [removeAccountOpen, setRemoveAccountOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [removingAccount, setRemovingAccount] = useState(false);
  const [resetting, setResetting] = useState(false);
  const toast = useSettingsToast();
  const setToast = (v: { text: string; success: boolean }) => toast.show(v.text, v.success);

  const hasDemo = !!demoStatus?.hasDemo;
  const hasDemoUser = !!demoStatus?.hasDemoUser;
  const isCurrentUserDemo = !!demoStatus?.isCurrentUserDemo;
  const demoIsLastAdmin = !!demoStatus?.demoIsLastAdmin;
  const otherUserCount = demoStatus?.otherUserCount ?? 0;
  const showDemoPanel = hasDemo || hasDemoUser;

  // The header badge links to /dashboard#demo-data; the panel only mounts once
  // the status query resolves, so scroll to it ourselves when it appears.
  useEffect(() => {
    if (showDemoPanel && window.location.hash === "#demo-data") {
      document.getElementById("demo-data")?.scrollIntoView({ block: "start" });
    }
  }, [showDemoPanel]);

  const invalidateAfterDemoChange = () => {
    for (const key of ["demo-status", "libraries", "dashboard-stats", "dashboard-activity", "users"]) {
      queryClient.invalidateQueries({ queryKey: [key] });
    }
    router.refresh();
  };

  const handleClearDemo = async () => {
    setClearing(true);
    try {
      const res = await fetch("/api/setup/demo?scope=libraries", { method: "DELETE" });
      if (!res.ok) throw new Error();
      setClearOpen(false);
      invalidateAfterDemoChange();
      setToast({ text: t("demoCleared"), success: true });
    } catch {
      setToast({ text: t("demoActionFailed"), success: false });
    } finally {
      setClearing(false);
    }
  };

  const handleRemoveDemoAccount = async () => {
    setRemovingAccount(true);
    try {
      const res = await fetch("/api/setup/demo?scope=account", { method: "DELETE" });
      if (!res.ok) throw new Error();
      setRemoveAccountOpen(false);
      invalidateAfterDemoChange();
      setToast({ text: t("demoAccountRemoved"), success: true });
    } catch {
      setToast({ text: t("demoActionFailed"), success: false });
    } finally {
      setRemovingAccount(false);
    }
  };

  const handleFactoryReset = async () => {
    setResetting(true);
    try {
      const res = await fetch("/api/setup/demo?scope=all", { method: "DELETE" });
      if (!res.ok) throw new Error();
      const data: { usersRemaining: number; removedCurrentUser: boolean } = await res.json();
      // No accounts left → the app is back at first run. If only our own
      // account went, our session now points at a deleted user → sign out.
      if (data.usersRemaining === 0) {
        await signOut({ callbackUrl: "/setup" });
        return;
      }
      if (data.removedCurrentUser) {
        await signOut({ callbackUrl: "/login" });
        return;
      }
      setResetOpen(false);
      invalidateAfterDemoChange();
      setToast({ text: t("factoryResetDone"), success: true });
      setResetting(false);
    } catch {
      setResetting(false);
      setToast({ text: t("demoActionFailed"), success: false });
    }
  };

  const libraryUsage = stats?.libraryUsage ?? [];
  const maxBytes = libraryUsage.length > 0 ? libraryUsage[0].bytes : 0;

  // Per-library item count with the unit that matches the library's domain.
  const itemCountLabel = (type: string, count: number) =>
    t(
      type === "photo"
        ? "itemCountPhotos"
        : type === "music"
          ? "itemCountTracks"
          : type === "tvshow"
            ? "itemCountEpisodes"
            : "itemCountMovies",
      { count },
    );

  const activityMessage = (a: Activity) => {
    const library = a.library ?? "—";
    const name = a.name ?? "";
    switch (a.kind) {
      case "libraryCreated":
        return t("activityLibraryCreated", { library });
      case "libraryScanned":
        return t("activityLibraryScanned", { library });
      case "moviesAdded":
        return a.count === 1 && a.name
          ? t("activityMovieAdded", { name, library })
          : t("activityMoviesAdded", { count: a.count, library });
      case "tvShowsAdded":
        return a.count === 1 && a.name
          ? t("activityTvShowAdded", { name, library })
          : t("activityTvShowsAdded", { count: a.count, library });
      case "photosAdded":
        return a.count === 1 && a.name
          ? t("activityPhotoAdded", { name, library })
          : t("activityPhotosAdded", { count: a.count, library });
      case "albumsAdded":
        return a.count === 1 && a.name
          ? t("activityAlbumAdded", { name, library })
          : t("activityAlbumsAdded", { count: a.count, library });
      case "userCreated":
        return t("activityUserCreated", { name });
    }
  };

  const factoryResetDesc = otherUserCount > 0
    ? t("factoryResetDescKeepUsers", { count: otherUserCount })
    : t("factoryResetDesc");
  const factoryResetConfirmDesc = otherUserCount > 0
    ? t("factoryResetConfirmDescKeepUsers", { count: otherUserCount })
    : t("factoryResetConfirmDesc");

  return (
    <LiquidPage
      title={t("overview")}
      actions={
        <>
          <Button variant="outline" onClick={scanAll} disabled={anyScanning || libraries.length === 0}>
            <RefreshCw className={anyScanning ? "animate-spin" : ""} />
            {anyScanning ? t("scanningAll") : t("scanAllLibraries")}
          </Button>
          <Button variant="outline" asChild>
            <Link href="/dashboard/libraries?add=1">
              <Plus />
              {t("addLibrary")}
            </Link>
          </Button>
          <Button variant="outline" asChild>
            <Link href="/dashboard/users?add=1">
              <UserPlus />
              {t("addUser")}
            </Link>
          </Button>
        </>
      }
    >
      {/* Demo data first: it is the most actionable thing while it exists. */}
      {showDemoPanel && (
        <div id="demo-data" className="scroll-mt-24">
        <LiquidSection
          title={t("demoData")}
          description={hasDemo ? t("demoDataDesc") : t("demoDataAccountOnlyDesc")}
        >
          {isCurrentUserDemo && (
            <div className="flex gap-3 rounded-[1.1rem] bg-amber-300/[0.08] p-4">
              <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-300" />
              <div className="flex flex-col gap-1.5">
                <span className="text-[0.93rem] font-medium text-amber-100">{t("demoSignedInTitle")}</span>
                <span className="text-[0.84rem] leading-relaxed text-amber-100/75">{t("demoSignedInBody")}</span>
                <div className="flex flex-wrap gap-2 pt-1.5">
                  <Button variant="secondary" size="sm" asChild>
                    <Link href="/dashboard/users">{t("demoGoUsers")}</Link>
                  </Button>
                  <Button variant="ghost" size="sm" asChild>
                    <Link href="/profile">{t("demoGoProfile")}</Link>
                  </Button>
                </div>
              </div>
            </div>
          )}
          <Rows>
            {hasDemo && (
              <Row title={t("clearDemo")} desc={t("clearDemoDesc")}>
                <Button variant="outline" onClick={() => setClearOpen(true)}>
                  <Trash2 />
                  {t("clearDemo")}
                </Button>
              </Row>
            )}
            {hasDemoUser && (
              <Row
                title={t("removeDemoAccount")}
                desc={
                  <>
                    {t("removeDemoAccountDesc")}
                    {(isCurrentUserDemo || demoIsLastAdmin) && (
                      <span className="mt-1 block text-amber-200/85">
                        {isCurrentUserDemo ? t("removeDemoAccountSelf") : t("removeDemoAccountLastAdmin")}
                      </span>
                    )}
                  </>
                }
              >
                <Button variant="outline" onClick={() => setRemoveAccountOpen(true)} disabled={isCurrentUserDemo || demoIsLastAdmin}>
                  <UserX />
                  {t("removeDemoAccount")}
                </Button>
              </Row>
            )}
            {hasDemoUser && (
              <Row
                title={t("factoryReset")}
                desc={
                  <>
                    {factoryResetDesc}
                    {demoIsLastAdmin && <span className="mt-1 block text-amber-200/85">{t("factoryResetLastAdmin")}</span>}
                  </>
                }
              >
                <Button variant="destructive" onClick={() => setResetOpen(true)} disabled={demoIsLastAdmin}>
                  <AlertTriangle />
                  {t("factoryReset")}
                </Button>
              </Row>
            )}
          </Rows>
        </LiquidSection>
        </div>
      )}

      <LiquidSection>
        <div className="grid grid-cols-2 gap-x-6 gap-y-5 lg:grid-cols-4">
          <Stat label={t("totalItems")} value={stats?.totalItems ?? 0} />
          <Stat label={t("mediaLibraries")} value={stats?.totalLibraries ?? 0} />
          <Stat label={t("users")} value={stats?.totalUsers ?? 0} />
          <Stat label={t("diskUsage")} value={stats?.diskUsage ?? "—"} />
        </div>
      </LiquidSection>

      {libraryUsage.length > 0 && (
        <LiquidSection title={t("diskUsage")}>
          <div className="flex flex-col gap-4">
            {libraryUsage.map((lib) => {
              const pct = maxBytes > 0 ? (lib.bytes / maxBytes) * 100 : 0;
              return (
                <div key={lib.libraryId} className="flex flex-col gap-1.5">
                  <div className="flex items-baseline justify-between gap-4 text-[0.93rem]">
                    <div className="flex min-w-0 items-baseline gap-2.5">
                      <span className="truncate font-medium">{lib.libraryName}</span>
                      <span className="shrink-0 text-[0.8rem] text-[var(--lq-text-3)]">{itemCountLabel(lib.type, lib.itemCount)}</span>
                    </div>
                    <span className="shrink-0 font-mono text-[0.88rem] tabular-nums text-[var(--lq-text-2)]">{lib.formatted}</span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
                    <div className="h-full rounded-full bg-[#9aa3d8]/75" style={{ width: `${Math.max(pct, 0.5)}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </LiquidSection>
      )}

      <LiquidSection title={t("recentActivity")}>
        {activities.length === 0 ? (
          <p className="text-[0.93rem] text-[var(--lq-text-2)]">{t("noRecentActivity")}</p>
        ) : (
          <Rows>
            {activities.map((activity) => (
              <div key={activity.id} className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0">
                <p className="min-w-0 truncate text-[0.93rem]">{activityMessage(activity)}</p>
                <time
                  dateTime={activity.timestamp}
                  title={new Date(activity.timestamp).toLocaleString(locale)}
                  className="shrink-0 text-[0.84rem] text-[var(--lq-text-3)]"
                >
                  {formatRelative(activity.timestamp, locale)}
                </time>
              </div>
            ))}
          </Rows>
        )}
      </LiquidSection>

      <ConfirmDialog
        open={clearOpen}
        onOpenChange={setClearOpen}
        title={t("clearDemoConfirmTitle")}
        desc={t("clearDemoConfirmDesc")}
        onConfirm={handleClearDemo}
        confirmLabel={clearing ? t("clearingDemo") : t("clearDemo")}
        confirmDisabled={clearing}
      />
      <ConfirmDialog
        open={removeAccountOpen}
        onOpenChange={setRemoveAccountOpen}
        title={t("removeDemoAccountConfirmTitle")}
        desc={t("removeDemoAccountConfirmDesc")}
        onConfirm={handleRemoveDemoAccount}
        confirmLabel={removingAccount ? t("removingDemoAccount") : t("removeDemoAccount")}
        confirmDisabled={removingAccount}
        destructive
      />
      <ConfirmDialog
        open={resetOpen}
        onOpenChange={setResetOpen}
        title={t("factoryResetConfirmTitle")}
        desc={
          <>
            {factoryResetConfirmDesc}
            {isCurrentUserDemo && otherUserCount > 0 && <> {t("factoryResetSignOutNote")}</>}
          </>
        }
        onConfirm={handleFactoryReset}
        confirmLabel={resetting ? t("clearingDemo") : t("factoryReset")}
        confirmDisabled={resetting}
        destructive
      />

      {toast.node}
    </LiquidPage>
  );
}
